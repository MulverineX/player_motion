import { _, DataPointClass, type EnchantmentClass, execute, MCFunction, Score } from 'sandstone'
import type { Coordinates } from 'sandstone/arguments'

import { add_header, h3, indentnt, section, Tuple } from './util'
import { legacy_convert } from './convert_from_legacy'
import { exit_if_zero, global_description, impdoc_meta, xyz_internal, local_description, xyz, launch_obj } from './shared'
import * as crystal from './source/crystal'
import * as enchantment from './source/enchantment'
import { coordinatesParser } from 'sandstone/variables'

MCFunction('api/crystal/launch_global_xyz', (self) => {
    add_header(self,
        indentnt`
            Launches the player in the input direction with end crystal explosions.

            Must be executed \`at\` the player.

            Only supports players in survival mode, and does not support mounted players.
        `,
        impdoc_meta(global_description),
    )
    crystal.global_launch()
    _.return(1)
})

MCFunction('api/crystal/launch_local_xyz', (self) => {
    add_header(self,
        indentnt`
            Launches the player in the input direction relative to the current rotation context with end crystal explosions.

            Must be executed at the same position & dimension as the player.

            Only supports players in survival mode, and does not support mounted players.
        `,
        impdoc_meta(local_description),
    )
    crystal.local_launch()
    _.return(1)
})

MCFunction('api/enchantment/launch_global_xyz', (self) => {
    add_header(self,
        indentnt`
            Launches the player in the input direction

            Must be executed \`at\` the player

            Does not support players in spectator mode nor mounted players
        `,
        impdoc_meta(global_description)
    )
    enchantment.global_launch()
})


MCFunction('api/enchantment/launch_local_xyz', (self) => {
    add_header(self,
        indentnt`
            Launches the player in the input direction relative to the current rotation context.

            Does not support players in spectator mode nor mounted players.
        `,
        impdoc_meta(local_description),
    )
    enchantment.local_launch()
})

// TODO: types
const static_global_vector_crystals = new Map<string, {}>()
const static_local_vector_enchantments = new Map<string, EnchantmentClass>()

export function launch(
    vector: Coordinates,
    source?: 'crystal' | 'enchantment',
): void
export function launch(
    vector: ([Score, Score, Score] | [DataPointClass, DataPointClass, DataPointClass]),
    plane?: 'local' | 'global',
    source?: 'crystal' | 'enchantment',
): void
export function launch(
    vector_: ([Score, Score, Score] | [DataPointClass, DataPointClass, DataPointClass] | Coordinates),
    planeOrSource?: 'local' | 'global' | 'crystal' | 'enchantment',
    source_?: 'crystal' | 'enchantment',
) {
    if (Array.isArray(vector_)) {
        if (vector_[0] instanceof Score) {
            const vector = vector_ as Tuple<Score, 3>
            const plane = (planeOrSource ?? 'global') as 'local' | 'global'
            const source = source_ ?? 'crystal'

            // TODO: Use the input scores instead of the zyz api.launch scores and launch
            return
        }
        if (vector_[1] instanceof DataPointClass) {
            const vector = vector_ as Tuple<DataPointClass, 3>
            const plane = (planeOrSource ?? 'global') as 'local' | 'global'
            const source = source_ ?? 'crystal'

            // TODO: Skip score intermediary (except when needed for the enchantment bitfield storing) and launch
            return
        }
    }
    const coordinates = coordinatesParser(vector_)
    const plane = coordinates.values[0][0] === '^' ? 'local' : 'global'
    const vector = coordinates.values.map(c => plane === 'local' ? Number(c.slice(1)) : Number(c)) as [number, number, number]
    const source = (planeOrSource ?? 'crystal') as 'crystal' | 'enchantment'

    // TODO: For crystal, if the plane is `global`, this means pre-calculated end crystal count/positions relative to the player for every possible context
    // TODO: For enchantment, if the plane is `local`, this means a dedicated enchantment for every unique vector that is used on the "context rotation is the same as player rotation" route.
    // TODO: Launch
    return
}

const guard_player = () => {
    h3('Fail if the executor is not a player or is riding a vehicle')
    execute.if.entity('@s[type=!player]').run.returnCmd.fail()
    execute.on('vehicle').run.returnCmd.fail()
}

const strength = launch_obj('$strength')

MCFunction('api/launch_looking', (self) => {
    add_header(self,
        indentnt`
            Launches the player backward or forward along the current rotation context.

            Only supports players in survival mode, and does not support mounted players.
        `, {
            deprecated: 'Converts from a legacy end crystal explosion tuned launch strength into an accurate launch vector. The conversion is approximate and slower than using `api/crystal/launch_local_xyz` directly.',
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
        guard_player()

        h3('If strength is zero, return `0` to indicate no motion was applied')
        _.if(strength['=='](0)).return(0)
    })
    section('Convert', () => {
        h3('Zero out the x & y components of the local launch vector')
        xyz_internal[0]['='](0)
        xyz_internal[1]['='](0)

        h3('Convert the legacy crystal-tuned strength into an accurate z component, stored in the #z score')
        legacy_convert(strength).score(xyz_internal[2])
    })
    crystal.local_launch()

    _.return(1)
})

MCFunction('api/launch_xyz', (self) => {
    add_header(self,
        indentnt`
            Launches the player in the input direction

            Must be executed \`at\` the player

            Only supports players in survival mode, and does not support mounted players
        `, {
            deprecated: 'Converts from a legacy end crystal explosion tuned launch vector into an accurate launch vector. The conversion is approximate and slower than using `api/crystal/launch_global_xyz` directly.',
            scores: xyz.map((score, i) => ({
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
        guard_player()
        exit_if_zero()
    })
    section('Convert', () => {
        h3('Convert each legacy crystal-tuned input component into an accurate launch vector component, stored in the #x/#y/#z scores')
        xyz.forEach((input, i) => legacy_convert(input).score(xyz_internal[i]))
    })
    crystal.global_launch()

    _.return(1)
})
