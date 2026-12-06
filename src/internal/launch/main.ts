import { _, execute, gamemode, item, MCFunction, NBT, scoreboard, Selector } from 'sandstone'
import { add_header, h3, indentnt, section } from '../../util'
import { falling_creative_player } from '../predicate'
import { gamemode_scores } from '../scores'
import { store_x, store_y, store_z } from '../store'

export const launch_main = MCFunction('internal/launch/main', (self) => {
    add_header(self,
        indentnt`
            Launches the player along the internal launch vector.

            The launch is applied by the \`apply_impulse\` enchantment, which reads the launch
            vector as a binary score tree and applies one impulse per bit.
        `, {
            returns: {
                range: { any_of: [1] },
                description: '`1` if motion was applied.',
            },
        }
    )

    h3('Apply a dummy saddle with the `apply_impulse` enchantment to the player')
    item.replace.entity('@s', 'saddle').with('minecraft:saddle', {
        equippable: {
            slot: 'saddle',
            equip_sound: 'intentionally_empty',
        },
        enchantments: {
            'player_motion:internal/apply_impulse': NBT.int(1),
        },
    })

    h3('Convert the internal launch vector from scores into a binary score tree for use by the `apply_impulse` enchantment')
    store_x()
    store_y()
    store_z()

    section('Instantly trigger the `location_changed` launch by updating the player\'s world state', () => {
        const mode = gamemode_scores('#mode')
        const falling = gamemode_scores('#falling')

        h3('Record the current gamemode, to restore it after the launch')
        execute.if.entity(Selector('@s', { gamemode: 'survival' })).run(() => {
            scoreboard.players.set(mode, 2)
        })
        execute.if.entity(Selector('@s', { gamemode: 'adventure' })).run(() => {
            scoreboard.players.set(mode, 3)
        })

        h3('If the player is not in creative mode, swap into spectator mode')
        execute.if.score(mode, 'matches', '2..3').run(() => {
            gamemode('spectator')
        })

        h3('If the player was in survival mode, restore it, a successful `gamemode` execution result is always `1`')
        execute.store.success(mode).if.score(mode, 'matches', '2').run(() => {
            _.return.run.gamemode('survival')
        })

        h3('If the player was in adventure mode, restore it, a successful `gamemode` execution result is always `1`')
        execute.store.success(mode).if.score(mode, 'matches', '3').run(() => {
            _.return.run.gamemode('adventure')
        })

        h3('The player is in creative mode, if the player is falling, swap into adventure mode')
        scoreboard.players.set(falling, 0)
        execute.store.success(falling).if.predicate(falling_creative_player).run(() => {
            gamemode('adventure')
        })

        h3('Otherwise, swap into spectator mode')
        execute.if.score(falling, 'matches', '0').run(() => {
            gamemode('spectator')
        })

        h3('Restore the creative gamemode, a successful `gamemode` execution result is always `1`')
        _.return.run.gamemode('creative')
    })
})
