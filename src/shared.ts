import { _, forceload, MCFunction, NBT, Objective, Score, summon, UUID, type DataPointClass } from 'sandstone'
import { bl, h3, Tuple } from './util'

export const marker = UUID([1878161871, -1141028962, -1670132684, 1971739084])

export const launch_obj = Objective.create('api.launch')

export const xyz = [
    launch_obj('$x'),
    launch_obj('$y'),
    launch_obj('$z'),
] as const

export type LaunchVectorComponent = Score | DataPointClass<'storage'> | number

export type DynamicVector = Tuple<Score, 3> | Tuple<DataPointClass<'storage'>, 3>

export const is_score_vector = (vector: DynamicVector | Tuple<number, 3>): vector is Tuple<Score, 3> => vector[0] instanceof Score

export const global_description = [
    'Global X (east) velocity to launch with',
    'Global Y (skyward) velocity to launch with',
    'Global Z (south) velocity to launch with',
] as const

export const local_description = [
    'Local X (sideways) velocity to launch with',
    'Local Y (vertical) velocity to launch with',
    'Local Z (forward) velocity to launch with',
] as const

export const impdoc_meta = (score_description: readonly [string, string, string]) => ({
    scores: xyz.map((score, i) => ({
        score,
        description: score_description[i],
    })),
    returns: {
        range: { any_of: [0, 1] },
        description: '`0` if no motion was applied, `1` if a launch was queued.',
    },
} as const)

export const dummy = Objective.create('internal.dummy')

export const xyz_internal = [dummy('#x'), dummy('#y'), dummy('#z')] as const

export const exit_if_zero = () => {
    h3('If all input components are zero, return `0` to indicate no motion was applied')
    _.if(_.and(xyz.map(axis => axis['=='](0)))).return(0)
    bl()
}

MCFunction('internal/init', () => {
    forceload.remove([0, 0])
    forceload.add([0, 0])

    summon('minecraft:marker', '0 0 0', { UUID: NBT.intArray(marker.known) })
}, { runOnLoad: true })
