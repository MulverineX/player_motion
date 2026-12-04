import { _, execute, MCFunction, Objective, Selector } from 'sandstone'
import { add_header, h3, indentnt, section } from '../util'
import { say } from 'sandstone';

const launch_api = Objective.create('api.launch')

const launch_input = [
    launch_api('$x'),
    launch_api('$y'),
    launch_api('$z'),
] as const

const dummy = Objective.create('internal.dummy')

const launch = [dummy('#x'), dummy('#y'), dummy('#z')] as const

const local = [
    'Local X (sideways) velocity to launch with',
    'Local Y (vertical) velocity to launch with',
    'Local Z (forward) velocity to launch with',
] as const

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
    section('If the player viewport angle is the same as the context angle, skip rotation calculation', () => {
        const equal_context = dummy('#equal_context')
        h3('Test context against player')
        equal_context['='](0)
        execute.positioned('^ ^ ^1').rotated.as('@s').positioned('^ ^ ^-1')
            .store.result(equal_context).if.entity(Selector('@s', { distance: [null, 0.00001] }))

        h3('If the player is not looking directly along the polar axis, launch normally, pass the return value of `1` to indicate motion was applied')
        _.if(_.and(equal_context['=='](1), _.not(_.entity(Selector('@s', { x_rotation: -90 })))))
            .return.run(() => say('internal/launch/main goes here'))

        h3('Else, handle mojank\'s broken rotation math, pass the return value of `1` to indicate motion was applied')
        _.if(equal_context['=='](1))
            .return.run(() => say('internal/launch/handle_polar/local goes here'))
    })
    section('Else, proceed with rotation calculation', () => {
        // TODO: Do this with a math block instead
    })
    h3('Launch with local launch vector stored in modified #x/#y/#z scores, pass the return value of `1` to indicate motion was applied')
    say('internal/launch/main goes here')
})

const global = [
    'Global X (east) velocity to launch with',
    'Global Y (skyward) velocity to launch with',
    'Global Z (south) velocity to launch with',
] as const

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

        h3('If the player is looking directly along the polar axis, handle as a special case to mitigate mojank\'s broken rotation math, pass the return value of `1` to indicate motion was applied')
        _.if(_.entity(Selector('@s', { x_rotation: -90 })))
            .return.run(() => say('internal/launch/handle_polar/global goes here'))
    })
    section('Convert to local launch vector', () => {
        // TODO: Do this with a math block instead
    })

    h3('Launch with global launch vector stored in modified #x/#y/#z scores, pass the return value of `1` to indicate motion was applied')
    say('internal/launch/main goes here')
})
