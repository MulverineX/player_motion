import { _, Data, execute, Float, Integer, kill, MCFunction, Objective, Selector } from 'sandstone'
import { add_header, h3, indentnt, section } from '../util'
import { dummy, launch } from '../internal/scores'
import { legacy_convert } from '../internal/convert_from_legacy'
import { launch_main } from '../internal/launch/main'

const launch_api = Objective.create('api.launch')

const launch_input = [
    launch_api('$x'),
    launch_api('$y'),
    launch_api('$z'),
] as const

const local = [
    'Local X (sideways) velocity to launch with',
    'Local Y (vertical) velocity to launch with',
    'Local Z (forward) velocity to launch with',
] as const

const local_launch = _.Math({ x: Float, y: Float, z: Float }, (math, gx: Integer, gy: Integer, gz: Integer, yaw: Float, pitch: Float) => {
    const yaw_radians = math.toRadians(yaw)
    const pitch_radians = math.toRadians(pitch)

    const sin_yaw = math.sine(yaw_radians)
    const cos_yaw = math.cosine(yaw_radians)
    const sin_pitch = math.sine(pitch_radians)
    const cos_pitch = math.cosine(pitch_radians)

    math.return({
        x: math.truncate(math.add([
            math.multiply([gx, cos_yaw]),
            math.multiply([gz, sin_yaw]),
        ])),
        y: math.truncate(math.add([
            math.multiply([gx, math.multiply([sin_pitch, sin_yaw])]).negate(),
            math.multiply([gy, cos_pitch]),
            math.multiply([gz, math.multiply([sin_pitch, cos_yaw])]),
        ])),
        z: math.truncate(math.add([
            math.multiply([gx, math.multiply([cos_pitch, sin_yaw])]).negate(),
            math.multiply([gy, sin_pitch]).negate(),
            math.multiply([gz, math.multiply([cos_pitch, cos_yaw])]),
        ])),
    })
})

const context_launch = _.Math({ x: Float, y: Float, z: Float }, (math,
    lx: Integer, ly: Integer, lz: Integer,
    left_x: Float, left_y: Float, left_z: Float,
    up_x: Float, up_y: Float, up_z: Float,
    forward_x: Float, forward_y: Float, forward_z: Float,
    yaw: Float, pitch: Float,
) => {
    const yaw_radians = math.toRadians(yaw)
    const pitch_radians = math.toRadians(pitch)

    const sin_yaw = math.sine(yaw_radians)
    const cos_yaw = math.cosine(yaw_radians)
    const sin_pitch = math.sine(pitch_radians)
    const cos_pitch = math.cosine(pitch_radians)

    const gx = math.add([
        math.multiply([lx, left_x]),
        math.multiply([ly, up_x]),
        math.multiply([lz, forward_x]),
    ])
    const gy = math.add([
        math.multiply([lx, left_y]),
        math.multiply([ly, up_y]),
        math.multiply([lz, forward_y]),
    ])
    const gz = math.add([
        math.multiply([lx, left_z]),
        math.multiply([ly, up_z]),
        math.multiply([lz, forward_z]),
    ])

    math.return({
        x: math.truncate(math.add([
            math.multiply([gx, cos_yaw]),
            math.multiply([gz, sin_yaw]),
        ])),
        y: math.truncate(math.add([
            math.multiply([gx, math.multiply([sin_pitch, sin_yaw])]).negate(),
            math.multiply([gy, cos_pitch]),
            math.multiply([gz, math.multiply([sin_pitch, cos_yaw])]),
        ])),
        z: math.truncate(math.add([
            math.multiply([gx, math.multiply([cos_pitch, sin_yaw])]).negate(),
            math.multiply([gy, sin_pitch]).negate(),
            math.multiply([gz, math.multiply([cos_pitch, cos_yaw])]),
        ])),
    })
})

const probe_tag = 'player_motion.internal.probe'

const local_launch_flow = () => {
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
        const probe = (axis: string) => Selector('@e', {
            type: 'minecraft:marker',
            tag: `${probe_tag}.${axis}`,
            limit: 1,
        })
        const frame = Data('storage', 'internal/temp').select('context_frame')

        h3('Summon a probe marker on each axis of the context rotation frame, at the forceloaded world origin')
        execute.in('minecraft:overworld').positioned('0.0 0.0 0.0')
            .run.summon('minecraft:marker', '^1 ^ ^', { Tags: [`${probe_tag}.left`, probe_tag] })
        frame.select('left').set(Data('entity', probe('left'), 'Pos'))

        execute.in('minecraft:overworld').positioned('0.0 0.0 0.0')
            .run.summon('minecraft:marker', '^ ^1 ^', { Tags: [`${probe_tag}.up`, probe_tag] })
        frame.select('up').set(Data('entity', probe('up'), 'Pos'))

        execute.in('minecraft:overworld').positioned('0.0 0.0 0.0')
            .run.summon('minecraft:marker', '^ ^ ^1', { Tags: [`${probe_tag}.forward`, probe_tag] })
        frame.select('forward').set(Data('entity', probe('forward'), 'Pos'))

        h3('Remove the probe markers')
        kill(Selector('@e', { type: 'minecraft:marker', tag: probe_tag }))

        h3('Store the player\'s rotation (yaw and pitch) into storage')
        const rotation = Data('storage', 'internal/temp')
        rotation.select('yaw').set(Data('entity', '@s', 'Rotation[0]'))
        rotation.select('pitch').set(Data('entity', '@s', 'Rotation[1]'))

        h3('Convert the context-local launch vector into the player\'s local frame')
        const { x, y, z } = context_launch(
            launch[0], launch[1], launch[2],
            frame.select('left[0]'), frame.select('left[1]'), frame.select('left[2]'),
            frame.select('up[0]'), frame.select('up[1]'), frame.select('up[2]'),
            frame.select('forward[0]'), frame.select('forward[1]'), frame.select('forward[2]'),
            rotation.select('yaw'), rotation.select('pitch'),
        )

        h3('Store the local launch vector into the launch scores')
        launch[0].set(x.data(), 1)
        launch[1].set(y.data(), 1)
        launch[2].set(z.data(), 1)
    })
    h3('Launch with local launch vector stored in modified #x/#y/#z scores, pass the return value of `1` to indicate motion was applied')
    _.return.run(() => launch_main())
}

MCFunction('api/launch_local_xyz', (self) => {
    add_header(self,
        indentnt`
            Launches the player in the input direction relative to the current rotation context.

            Does not support players in spectator mode nor mounted players.
        `, {
            scores: launch_input.map((score, i) => ({
                score,
                description: local[i],
            })),
            returns: {
                range: { any_of: [0, 1] },
                description: '`0` if no motion was applied, `1` if motion was applied.',
            },
        }
    )
    section('Initialize', () => {
        h3('If all input components are zero, return `0` to indicate no motion was applied')
        _.if(_.and(launch_input.map(axis => axis['=='](0)))).return(0)

        h3('Store local launch vector into scores from input scores')
        launch_input.forEach((input, i) => launch[i]['='](input))
    })
    local_launch_flow()
})

const strength = launch_api('$strength')

MCFunction('api/launch_looking', (self) => {
    add_header(self,
        indentnt`
            Launches the player backward or forward along the current rotation context.

            Does not support players in spectator mode nor mounted players.
        `, {
            deprecated: 'Converts from a legacy end crystal explosion tuned launch strength into a `apply_impulse` launch vector. The conversion is approximate and slower than using `launch_local_xyz` directly.',
            scores: [
                {
                    score: strength,
                    range: [-64000, 64000],
                    description: 'Approximate local Z velocity to launch with',
                },
            ],
            returns: {
                range: { any_of: [0, 1] },
                description: '`0` if no motion was applied, `1` if motion was applied.',
            },
        }
    )
    section('Initialize', () => {
        h3('If the player is riding a vehicle, fail the launch, the new API requires unmounted players before launching')
        execute.on('vehicle').run(() => _.return.fail())

        h3('If strength is zero, return `0` to indicate no motion was applied')
        _.if(strength['=='](0)).return(0)
    })
    section('Convert', () => {
        h3('Zero out the x & y components of the local launch vector')
        launch[0]['='](0)
        launch[1]['='](0)

        h3('Convert the legacy crystal-tuned strength into the `apply_impulse` method z component, stored in the #z score')
        launch[2].set(legacy_convert(strength).score())
    })
    local_launch_flow()
})

const global = [
    'Global X (east) velocity to launch with',
    'Global Y (skyward) velocity to launch with',
    'Global Z (south) velocity to launch with',
] as const

/** Launches along the global launch vector stored in the #x/#y/#z scores. */
const global_launch_flow = () => {
    section('Convert to local launch vector', () => {
        h3('Store the player\'s rotation (yaw and pitch) into storage')
        const rotation = Data('storage', 'internal/temp')
        const yaw_storage = rotation.select('yaw')
        const pitch_storage = rotation.select('pitch')

        yaw_storage.set(Data('entity', '@s', 'Rotation[0]'))
        pitch_storage.set(Data('entity', '@s', 'Rotation[1]'))

        h3('Convert the global launch vector into the player\'s local frame')
        // See `local_launch` for the frame this projects onto.
        const { x, y, z } = local_launch(launch[0], launch[1], launch[2], yaw_storage, pitch_storage)

        h3('Store the local launch vector into the launch scores')
        launch[0].set(x.data(), 1)
        launch[1].set(y.data(), 1)
        launch[2].set(z.data(), 1)
    })

    h3('Launch with global launch vector stored in modified #x/#y/#z scores, pass the return value of `1` to indicate motion was applied')
    _.return.run(() => launch_main())
}

MCFunction('api/launch_global_xyz', (self) => {
    add_header(self,
        indentnt`
            Launches the player in the input direction

            Must be executed \`at\` the player

            Does not support players in spectator mode nor mounted players
        `, {
            scores: launch_input.map((score, i) => ({
                score,
                description: global[i],
            })),
            returns: {
                range: { any_of: [0, 1] },
                description: '`0` if no motion was applied, `1` if motion was applied.',
            },
        }
    )
    section('Initialize', () => {
        h3('If all input components are zero, return `0` to indicate no motion was applied')
        _.if(_.and(launch_input.map(axis => axis['=='](0)))).return(0)

        h3('Store global launch vector into scores from input scores')
        launch_input.forEach((input, i) => launch[i]['='](input))
    })
    global_launch_flow()
})

MCFunction('api/launch_xyz', (self) => {
    add_header(self,
        indentnt`
            Launches the player in the input direction

            Must be executed \`at\` the player

            Does not support players in spectator mode nor mounted players
        `, {
            deprecated: 'Converts from a legacy end crystal explosion tuned launch vector into a `apply_impulse` launch vector. The conversion is approximate and slower than using `launch_global_xyz` directly.',
            scores: launch_input.map((score, i) => ({
                score,
                range: [-64000, 64000],
                description: `Approximate global ${'XYZ'[i]} velocity to launch with`,
            })),
            returns: {
                range: { any_of: [0, 1] },
                description: '`0` if no motion was applied, `1` if motion was applied.',
            },
        }
    )
    section('Initialize', () => {
        h3('If the player is riding a vehicle, fail the launch, the new API requires unmounted players before launching')
        execute.on('vehicle').run(() => _.return.fail())

        h3('If all input components are zero, return `0` to indicate no motion was applied')
        _.if(_.and(launch_input.map(axis => axis['=='](0)))).return(0)
    })
    section('Convert', () => {
        h3('Convert each legacy crystal-tuned input component into an `apply_impulse` launch vector component, stored in the #x/#y/#z scores')
        launch_input.forEach((input, i) => {
            /**
             * TODO:
             * this should use a new overload via: `legacy_convert(input).score(launch[i])` and it should be one command per conversion, not three.
             * TODO:
             * `execute store result score #z player_motion.internal.dummy run compute default integer player_motion:math_0_branch_01jv2a74`
             */ 
            launch[i].set(legacy_convert(input).score())
        })
    })
    global_launch_flow()
})
