import { _, forceload, item, MCFunction, NBT, Objective, summon } from 'sandstone'
import { bl, h3 } from './util'
import { trigger_bat_tag, trigger_bat_uuid } from './source/crystal'

/** The persistent probe marker, addressed by UUID. */
export const probe_marker = '6ff279cf-bbfd-479e-9c73-cc34758659cc'

/** Fixed UUID for the persistent probe marker, so it is always the same entity. */
export const probe_marker_uuid = [1878161871, -1141028962, -1670132684, 1971739084]

export const launch_obj = Objective.create('api.launch')

export const xyz = [
    launch_obj('$x'),
    launch_obj('$y'),
    launch_obj('$z'),
] as const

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

export const launch_reset = MCFunction('internal/launch/reset', () => {
    h3('Per Smithed specification, clear saddle slot after use rather than just removing the enchantment')
    item.replace.entity('@s', 'saddle').with('minecraft:air')
})

MCFunction('internal/init', () => {
    forceload.remove([0, 0])
    forceload.add([0, 0])

    summon('minecraft:bat', '0 0 0', {
        UUID: NBT.intArray(trigger_bat_uuid),
        Tags: [trigger_bat_tag],
        NoAI: true,
        Silent: true,
        NoGravity: true,
        PersistenceRequired: true,
        Health: NBT.float(1_000_000),
        attributes: [{ id: 'minecraft:max_health', base: 1_000_000.0 }],
        active_effects: [{
            id: 'minecraft:regeneration',
            amplifier: NBT.byte(127),
            duration: NBT.int(-1),
            show_particles: false,
            show_icon: false,
        }],
    })

    summon('minecraft:marker', '0 0 0', { UUID: NBT.intArray(probe_marker_uuid) })
}, { runOnLoad: true })
