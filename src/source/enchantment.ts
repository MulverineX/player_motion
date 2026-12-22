import { _, Data, Enchantment, execute, Float, Integer, item, MCFunction, NBT, Objective, Predicate, type EnchantmentClass, Score, scoreboard, Selector, tp } from 'sandstone'
import { xyz_internal, exit_if_zero, xyz, type DynamicVector, type LaunchVectorComponent, marker } from '../shared'
import { h3, numeric_resource_name, section, Tuple } from '../util'

type LocationChanged = NonNullable<
    NonNullable<Parameters<typeof Enchantment>[1]['effects']>['minecraft:location_changed']
>[number]

function location_changed(name: string, effects: LocationChanged[]) {
    return Enchantment(name, {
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
                        function: MCFunction('internal/launch/reset', () => {
                            h3('Per Smithed specification, clear saddle slot after use rather than just removing the enchantment')
                            item.replace.entity('@s', 'saddle').with('minecraft:air')
                        }),
                    },
                },
                ...effects,
            ],
        },
    })
}

const global_to_local_scores = _.Math({ x: Integer, y: Integer, z: Integer }, (_,
    gx: Float, gy: Float, gz: Float,
    yaw: Float, pitch: Float,
    scale: Float,
) => {
    const yaw_radians = _.toRadians(yaw)
    const pitch_radians = _.toRadians(pitch)

    const sin_yaw = _.sine(yaw_radians)
    const cos_yaw = _.cosine(yaw_radians)
    const sin_pitch = _.sine(pitch_radians)
    const cos_pitch = _.cosine(pitch_radians)

    const local_x = _.add([
        _.multiply([gx, cos_yaw]),
        _.multiply([gz, sin_yaw]),
    ])
    const local_y = _.add([
        _.multiply([gx, _.multiply([sin_pitch, sin_yaw])]).negate(),
        _.multiply([gy, cos_pitch]),
        _.multiply([gz, _.multiply([sin_pitch, cos_yaw])]),
    ])
    const local_z = _.add([
        _.multiply([gx, _.multiply([cos_pitch, sin_yaw])]).negate(),
        _.multiply([gy, sin_pitch]).negate(),
        _.multiply([gz, _.multiply([cos_pitch, cos_yaw])]),
    ])

    _.return({
        x: _.integer(_.truncate(_.multiply(local_x, scale))),
        y: _.integer(_.truncate(_.multiply(local_y, scale))),
        z: _.integer(_.truncate(_.multiply(local_z, scale))),
    })
})

const falling_creative_player = Predicate('internal/falling_creative_player', {
    type: 'entity_properties',
    entity: 'this',
    predicate: {
        flags: {
            is_on_ground: false,
            is_flying: false,
        },
    },
})

function trigger_launch() {section('Instantly trigger the `location_changed` launch by updating the player\'s world state', () => {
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
    execute.store.success(falling).if.predicate(falling_creative_player).run.gamemode('adventure')

    h3('Otherwise, swap into spectator mode')
    execute.if.score(falling, 'matches', '0').run.gamemode('spectator')

    h3('Restore the creative gamemode, return with `gamemode` result of `1`')
    _.return.run.gamemode('creative')
})}

const set_saddle = (enchantment: EnchantmentClass) => item.replace.entity('@s', 'saddle')
    .with('minecraft:saddle', {
        equippable: { slot: 'saddle', equip_sound: 'intentionally_empty' },
        enchantments: { [`${enchantment.toString()}`]: NBT.int(1) },
    }
)

const store = Objective.create('internal.store')

const stored_bits = ['x', 'y', 'z'].map(
    (axis) => Array.from({ length: 32 }, (_, index) => store(`#${axis}.${index}`))
) as unknown as Tuple<Tuple<Score, 32>, 3>

const apply_impulse = location_changed(
    'internal/apply_impulse',
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]].flatMap((direction, i) =>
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
)

const store_axis = (['x', 'y', 'z'] as const).map((axis) => MCFunction(`internal/store/${axis}`, () => {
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
}))

function launch_from_scores() {
    set_saddle(apply_impulse)

    h3('Convert the internal launch vector from scores into a binary score tree for use by the `apply_impulse` enchantment')
    store_axis.forEach((axis) => axis())

    trigger_launch()
}

const storage = Data('storage', 'internal/temp')

function probe_player_rotation(reset = true) {
    h3('Probe the player rotation with a Marker')
    execute.rotated.as('@s').run.tp(marker, '~ ~ ~', '~ ~')
    const rotation = storage.select('player_rotation')
    rotation.set(Data('entity', marker, 'Rotation'))
    if (reset) {
        h3('Teleport the probe marker back to the world origin')
        execute.in('minecraft:overworld').run.tp(marker, '0 0 0')
    }
    return rotation
}

function local_launch_internal(
    on_equal_context: () => void = () => launch_from_scores(),
    inputs: Tuple<LaunchVectorComponent, 3> = xyz,
    input_scale = inputs[0] instanceof Score ? 1 : 10_000,
) {
    section('If the player viewport angle is the same as the context angle, skip rotation calculation', () => {
        execute.positioned('^ ^ ^1').rotated.as('@s').positioned('^ ^ ^-1')
            .unless.entity(Selector('@s', { distance: [null, 0.00001] })).run.returnCmd.run(() => on_equal_context())
    })
    section('Else, proceed with rotation calculation', () => {
        h3('Probe the context rotation with a Marker')
        tp(marker, '~ ~ ~', '~ ~')
        const rotation = storage
        const context_rotation = rotation.select('context_rotation')
        context_rotation.set(Data('entity', marker, 'Rotation'))

        const player_rotation = probe_player_rotation(false)

        h3('Teleport the probe marker back to the world origin')
        execute.in('minecraft:overworld').run.tp(marker, '0 0 0')

        h3('Convert the context-local launch vector into the player\'s local frame')
        const { x, y, z } = _.Math({ x: Integer, y: Integer, z: Integer }, (_,
            lx: Float, ly: Float, lz: Float,
            context_yaw: Float, context_pitch: Float,
            player_yaw: Float, player_pitch: Float,
            scale: Float,
        ) => {
            const vx = _.multiply([lx, scale])
            const vy = _.multiply([ly, scale])
            const vz = _.multiply([lz, scale])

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
                _.multiply(vz, cos_context_pitch),
                _.multiply(vy, sin_context_pitch),
            )
            const up = _.subtract(
                _.multiply(vy, cos_context_pitch),
                _.multiply(vz, sin_context_pitch),
            )
            const rotated_depth = _.subtract(
                _.multiply(depth, cos_delta_yaw),
                _.multiply(vx, sin_delta_yaw),
            )

            _.return({
                x: _.integer(_.truncate(_.add(
                    _.multiply(vx, cos_delta_yaw),
                    _.multiply(depth, sin_delta_yaw),
                ))),
                y: _.integer(_.truncate(_.add(
                    _.multiply(rotated_depth, sin_player_pitch),
                    _.multiply(up, cos_player_pitch),
                ))),
                z: _.integer(_.truncate(_.subtract(
                    _.multiply(rotated_depth, cos_player_pitch),
                    _.multiply(up, sin_player_pitch),
                ))),
            })
        })(
            inputs[0], inputs[1], inputs[2],
            context_rotation.select('[0]'), context_rotation.select('[1]'),
            player_rotation.select('[0]'), player_rotation.select('[1]'),
            input_scale,
        )

        h3('Store the local launch vector into the launch scores')
        x.score(xyz_internal[0])
        y.score(xyz_internal[1])
        z.score(xyz_internal[2])
    })
    h3('Launch with local launch vector stored in modified #x/#y/#z scores, pass the return value of `1` to indicate motion was applied')
    launch_from_scores()
}

const static_local_vector_enchantments = new Map<string, EnchantmentClass>()

export const launch_static_local_inputs = (vector: Tuple<number, 3>) => {
    const static_enchantment = (() => {
        const key = vector.join(',')
        let cached = static_local_vector_enchantments.get(key)
        if (!cached) {
            cached = location_changed(
                `internal/static_local/${numeric_resource_name(vector)}`,
                vector.flatMap((component, axis) => component === 0 ? [] : [{
                    effect: {
                        type: 'apply_impulse',
                        direction: [[1, 0, 0], [0, 1, 0], [0, 0, 1]][axis],
                        coordinate_scale: [1, 1, 1],
                        magnitude: component,
                    },
                } as LocationChanged]),
            )
            static_local_vector_enchantments.set(key, cached)
        }
        return cached
    })()

    local_launch_internal(() => {
        set_saddle(static_enchantment)
        trigger_launch()
    }, vector)
}

export const launch_inputs = (vector: DynamicVector | Tuple<number, 3>, plane: 'local' | 'global' = 'global') => {
    if (plane === 'global') {
        const rotation = probe_player_rotation()
        const { x, y, z } = global_to_local_scores(
            vector[0], vector[1], vector[2],
            rotation.select('[0]'), rotation.select('[1]'),
            vector[0] instanceof Score ? 1 : 10_000,
        )
        x.score(xyz_internal[0])
        y.score(xyz_internal[1])
        z.score(xyz_internal[2])
        launch_from_scores()
        return
    }

    local_launch_internal(() => {
        vector.forEach((component, axis) => {
            if (typeof component === 'number') {
                xyz_internal[axis].set(Math.trunc(component * 10_000))
            } else if (component instanceof Score) {
                xyz_internal[axis].set(component)
            } else {
                xyz_internal[axis].set(component, 10_000)
            }
        })
        launch_from_scores()
    },
    vector)
}

export const local_launch = () => {
    section('Initialize', () => {
        h3('If all input components are zero, return `0` to indicate no motion was applied')
        _.if(_.and(xyz.map(axis => axis['=='](0)))).return(0)
    })
    local_launch_internal(
        () => {
            h3('Store local launch vector into scores from input scores')
            xyz.forEach((input, i) => xyz_internal[i]['='](input))
            launch_from_scores()
        },
        xyz,
    )
}

export const global_launch = () => {
    section('Initialize', () => {
        exit_if_zero()
    })
    section('Convert to local launch vector', () => {
        const rotation = probe_player_rotation()

        h3('Convert the global launch vector into the player\'s local frame')
        const { x, y, z } = global_to_local_scores(
            xyz[0], xyz[1], xyz[2],
            rotation.select('[0]'), rotation.select('[1]'),
            1,
        )

        h3('Store the local launch vector into the launch scores')
        x.score(xyz_internal[0])
        y.score(xyz_internal[1])
        z.score(xyz_internal[2])
    })

    h3('Launch with global launch vector stored in modified #x/#y/#z scores, pass the return value of `1` to indicate motion was applied')
    launch_from_scores()
}