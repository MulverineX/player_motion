import { _, Data, Enchantment, execute, Float, Integer, item, MCFunction, NBT, Objective, Predicate, type Score, scoreboard, Selector, tp } from 'sandstone'
import { dummy, xyz_internal, launch_reset, exit_if_zero, xyz, probe_marker } from '../shared'
import { h3, section, Tuple } from '../util'

type LocationChanged = NonNullable<
    NonNullable<Parameters<typeof Enchantment>[1]['effects']>['minecraft:location_changed']
>[number]

const store = Objective.create('internal.store')

const stored_bits = ['x', 'y', 'z'].map(
    (axis) => Array.from({ length: 32 }, (_, index) => store(`#${axis}.${index}`))
) as unknown as Tuple<Tuple<Score, 32>, 3>

const bit_impulses = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].flatMap((direction, i) =>
    stored_bits[i].map((score, index) => {
        const bit = index
        const sign = bit === 32 - 1 ? -1 : 1

        return {
            requirements: {
                type: 'int_value_check',
                value: {
                    type: 'score',
                    target: { type: 'fixed', name: score.target },
                    score: score.objective,
                },
                test: 1,
            },
            effect: {
                type: 'apply_impulse',
                direction,
                coordinate_scale: [1, 1, 1],
                magnitude: sign * (2 ** bit) / 10_000,
            },
        } as LocationChanged
    })
)

const apply_impulse = Enchantment('internal/apply_impulse', {
    description: '',
    supported_items: ['saddle'],
    weight: 1,
    max_level: 1,
    min_cost: { base: 0, per_level_above_first: 0 },
    max_cost: { base: 0, per_level_above_first: 0 },
    anvil_cost: 0,
    slots: ['saddle'],
    effects: {
        'location_changed': [
            {
                effect: {
                    type: 'run_function',
                    function: launch_reset,
                },
            },
            ...bit_impulses,
        ],
    },
})

const store_axis = (axis: 'x' | 'y' | 'z') => MCFunction(`internal/store/${axis}`, () => {
    const value = xyz_internal[{ x: 0, y: 1, z: 2 }[axis]]
    const bits = stored_bits[{ x: 0, y: 1, z: 2 }[axis]]

    h3('Reset every bit of the score tree')
    let reset = execute.store.result.score(bits[0])
    for (const bit of bits.slice(1)) {
        reset = reset.store.result.score(bit)
    }
    reset.run.scoreboard.players.set(bits[32 - 1], 0)

    h3('If the component is zero, there is nothing to store')
    _.if(value['=='](0)).return(1)

    h3('If the component is negative, shift it into the positive range and set the sign bit')
    execute
        .store.success(bits[32 - 1])
        .if.score(value, 'matches', '..-1')
        .run.scoreboard.players.add(value, 2147483647)

    h3('Take the bits of the component, from the most significant one down to the least significant one')
    for (let index = 32 - 2; index >= 1; index--) {
        execute
            .store.success(bits[index])
            .if.score(value, 'matches', `${2 ** index}..`)
            .run.scoreboard.players.remove(value, 2 ** index)
    }

    h3('The least significant bit is whatever is left of the component')
    _.if(value['>='](1), () => {
        scoreboard.players.set(bits[0], 1)
    })
})

const launch_main = MCFunction('internal/launch/main', () => {
    h3('Apply a dummy saddle with the `apply_impulse` enchantment to the player')
    item.replace.entity('@s', 'saddle').with('minecraft:saddle', {
        equippable: { slot: 'saddle', equip_sound: 'intentionally_empty' },
        enchantments: { [`${apply_impulse.toString()}`]: NBT.int(1) },
    })

    h3('Convert the internal launch vector from scores into a binary score tree for use by the `apply_impulse` enchantment')
    for (const axis of ['x', 'y', 'z'] as const) store_axis(axis)()

    section('Instantly trigger the `location_changed` launch by updating the player\'s world state', () => {
        const gamemode_scores = Objective.create('internal.gamemode')
        const mode = gamemode_scores('#mode')
        const falling = gamemode_scores('#falling')

        h3('Record the current gamemode for flow and restoration')
        execute.if.entity(Selector('@s', { gamemode: 'survival' })).run(() => mode.set(2))
        execute.if.entity(Selector('@s', { gamemode: 'adventure' })).run(() => mode.set(3))

        h3('If the player is not in creative mode, swap into spectator mode')
        execute.if.score(mode, 'matches', '2..3').run.gamemode('spectator')

        h3('If the player was in survival mode, restore it, return with `gamemode` result of `1`')
        execute.store.success(mode).if.score(mode, 'matches', '2').run.returnCmd.run.gamemode('survival')

        h3('If the player was in adventure mode, restore it, return with `gamemode` result of `1`')
        execute.store.success(mode).if.score(mode, 'matches', '3').run.returnCmd.run.gamemode('adventure')

        h3('The player is in creative mode, if the player is falling, swap into adventure mode')
        scoreboard.players.set(falling, 0)
        execute.store.success(falling).if.predicate(Predicate('internal/falling_creative_player', {
            type: 'entity_properties',
            entity: 'this',
            predicate: {
                flags: {
                    is_on_ground: false,
                    is_flying: false,
                },
            },
        })).run.gamemode('adventure')

        h3('Otherwise, swap into spectator mode')
        execute.if.score(falling, 'matches', '0').run.gamemode('spectator')

        h3('Restore the creative gamemode, return with `gamemode` result of `1`')
        _.return.run.gamemode('creative')
    })
})

export const local_launch = () => {
    section('Initialize', () => {
        h3('If all input components are zero, return `0` to indicate no motion was applied')
        _.if(_.and(xyz.map(axis => axis['=='](0)))).return(0)

        h3('Store local launch vector into scores from input scores')
        xyz.forEach((input, i) => xyz_internal[i]['='](input))
    })
    section('If the player viewport angle is the same as the context angle, skip rotation calculation', () => {
        const equal_context = dummy('#equal_context')
        h3('Test context against player')
        equal_context['='](0)
        execute.positioned('^ ^ ^1').rotated.as('@s').positioned('^ ^ ^-1')
            .store.result(equal_context).if.entity(Selector('@s', { distance: [null, 0.00001] }))

        h3('Launch normally, pass the return value of `1` to indicate motion was applied')
        _.if(equal_context['=='](1))
            .return.run(() => launch_main())
    })
    section('Else, proceed with rotation calculation', () => {
        h3('Probe the context rotation with a Marker')
        tp(probe_marker, '~ ~ ~', '~ ~')
        const rotation = Data('storage', 'internal/temp')
        const context_rotation = rotation.select('context_rotation')
        context_rotation.set(Data('entity', probe_marker, 'Rotation'))

        h3('Teleport the probe marker back to the world origin')
        execute.in('minecraft:overworld').run.tp(probe_marker, '0 0 0')

        h3('Store the player\'s rotation (yaw and pitch) into storage')
        const player_rotation = rotation.select('player_rotation')
        player_rotation.set(Data('entity', '@s', 'Rotation'))

        h3('Convert the context-local launch vector into the player\'s local frame')
        const { x, y, z } = _.Math({ x: Float, y: Float, z: Float }, (_,
            lx: Integer, ly: Integer, lz: Integer,
            context_yaw: Float, context_pitch: Float,
            player_yaw: Float, player_pitch: Float,
        ) => {
            const delta_yaw = _.toRadians(_.subtract(player_yaw, context_yaw))
            const context_pitch_radians = _.toRadians(context_pitch)
            const player_pitch_radians = _.toRadians(player_pitch)

            const sin_delta_yaw = _.sine(delta_yaw)
            const cos_delta_yaw = _.cosine(delta_yaw)
            const sin_context_pitch = _.sine(context_pitch_radians)
            const cos_context_pitch = _.cosine(context_pitch_radians)
            const sin_player_pitch = _.sine(player_pitch_radians)
            const cos_player_pitch = _.cosine(player_pitch_radians)

            const depth = _.add(
                _.multiply(lz, cos_context_pitch),
                _.multiply(ly, sin_context_pitch),
            )
            const up = _.subtract(
                _.multiply(ly, cos_context_pitch),
                _.multiply(lz, sin_context_pitch),
            )
            const rotated_depth = _.subtract(
                _.multiply(depth, cos_delta_yaw),
                _.multiply(lx, sin_delta_yaw),
            )

            _.return({
                x: _.truncate(_.add(
                    _.multiply(lx, cos_delta_yaw),
                    _.multiply(depth, sin_delta_yaw),
                )),
                y: _.truncate(_.add(
                    _.multiply(rotated_depth, sin_player_pitch),
                    _.multiply(up, cos_player_pitch),
                )),
                z: _.truncate(_.subtract(
                    _.multiply(rotated_depth, cos_player_pitch),
                    _.multiply(up, sin_player_pitch),
                )),
            })
        })(
            xyz_internal[0], xyz_internal[1], xyz_internal[2],
            context_rotation.select('[0]'), context_rotation.select('[1]'),
            player_rotation.select('[0]'), player_rotation.select('[1]'),
        )

        h3('Store the local launch vector into the launch scores')
        xyz_internal[0].set(x.data(), 1)
        xyz_internal[1].set(y.data(), 1)
        xyz_internal[2].set(z.data(), 1)
    })
    h3('Launch with local launch vector stored in modified #x/#y/#z scores, pass the return value of `1` to indicate motion was applied')
    _.return.run(() => launch_main())
}

export const global_launch = () => {
    section('Initialize', () => {
        exit_if_zero()

        h3('Store global launch vector into scores from input scores')
        xyz.forEach((input, i) => xyz_internal[i]['='](input))
    })
    section('Convert to local launch vector', () => {
        h3('Probe the player rotation with a Marker')
        execute.rotated.as('@s').run.tp(probe_marker, '~ ~ ~', '~ ~')
        const rotation = Data('storage', 'internal/temp', 'rotation')
        rotation.set(Data('entity', probe_marker, 'Rotation'))

        h3('Teleport the probe marker back to the world origin')
        execute.in('minecraft:overworld').run.tp(probe_marker, '0 0 0')

        h3('Convert the global launch vector into the player\'s local frame')
        const { x, y, z } = _.Math({ x: Float, y: Float, z: Float }, (_, 
            gx: Integer, gy: Integer, gz: Integer,
            yaw: Float, pitch: Float,
        ) => {
            const yaw_radians = _.toRadians(yaw)
            const pitch_radians = _.toRadians(pitch)

            const sin_yaw = _.sine(yaw_radians)
            const cos_yaw = _.cosine(yaw_radians)
            const sin_pitch = _.sine(pitch_radians)
            const cos_pitch = _.cosine(pitch_radians)

            _.return({
                x: _.truncate(_.add([
                    _.multiply([gx, cos_yaw]),
                    _.multiply([gz, sin_yaw]),
                ])),
                y: _.truncate(_.add([
                    _.multiply([gx, _.multiply([sin_pitch, sin_yaw])]).negate(),
                    _.multiply([gy, cos_pitch]),
                    _.multiply([gz, _.multiply([sin_pitch, cos_yaw])]),
                ])),
                z: _.truncate(_.add([
                    _.multiply([gx, _.multiply([cos_pitch, sin_yaw])]).negate(),
                    _.multiply([gy, sin_pitch]).negate(),
                    _.multiply([gz, _.multiply([cos_pitch, cos_yaw])]),
                ])),
            })
        })(...xyz_internal, rotation.select('[0]'), rotation.select('[1]'))

        h3('Store the local launch vector into the launch scores')
        xyz_internal[0].set(x.data(), 1)
        xyz_internal[1].set(y.data(), 1)
        xyz_internal[2].set(z.data(), 1)
    })

    h3('Launch with global launch vector stored in modified #x/#y/#z scores, pass the return value of `1` to indicate motion was applied')
    _.return.run(() => launch_main())
}