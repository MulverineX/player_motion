import { _, Advancement, attribute, damage, Data, execute, gamemode, kill, Macro as $, MCFunction, Selector, tp, NBT, Float, Integer, type DataPointClass } from 'sandstone'
import { h3, section } from '../util'
import { dummy, exit_if_zero, probe_marker, xyz } from '../shared'

/**
 * Solves for the end crystal placement that makes the summed explosion knockback equal the
 * launch vector.
 *
 * An explosion pushes an entity along `eye - crystal` (normalized) with a power of
 * `1 - |feet - crystal| / 12`, so the direction is measured from the eye while the falloff is
 * measured from the feet. Placing every crystal on the line through the eye that points along
 * the launch vector makes the direction exact, and leaves the distance along that line to solve
 * for the power:
 *
 * `L = h * v_y / |v| + sqrt(D^2 - h^2 * (v_x^2 + v_z^2) / |v|^2)` where `h` is the eye height
 * and `D = 12 * (1 - power)` is the feet to crystal distance that delivers `power`.
 *
 * A single crystal cannot deliver more than `1 - h / 12` (the crystal would have to sit on the
 * eye to keep the direction exact), so the power is split evenly across `count` crystals.
 */
export const crystal_offsets = _.Math({ dx: Float, dy: Float, dz: Float, count: Integer }, (_,
    vx: Float, vy: Float, vz: Float,
    eye_y: Float, feet_y: Float,
) => {
    const power = _.vectorLength(vx, vy, vz)
    const eye_height = _.subtract(eye_y, feet_y)

    const max_power = _.subtract(_.float(1), _.divide(_.add(eye_height, 0.5), 12))
    const count = _.integer(_.ceil(_.divide(power, max_power)))
    const crystal_power = _.divide(power, _.float(count))
    const feet_distance = _.multiply(_.subtract(_.float(1), crystal_power), 12)

    const horizontal_sq = _.divide(
        _.add(_.multiply(vx, vx), _.multiply(vz, vz)),
        _.multiply(power, power),
    )
    const eye_distance = _.add(
        _.multiply(_.divide(vy, power), eye_height),
        _.sqrt(_.subtract(
            _.multiply(feet_distance, feet_distance),
            _.multiply(_.multiply(eye_height, eye_height), horizontal_sq),
        )),
    )

    const scale = _.divide(eye_distance, power)

    _.return({
        dx: _.multiply(scale, vx).negate(),
        dy: _.multiply(scale, vy).negate(),
        dz: _.multiply(scale, vz).negate(),
        count,
    })
})

/**
 * Converts a launch vector in the player's look frame into the global frame.
 *
 * This is the inverse of the rotation `apply_impulse` applies, `rotationY(-yaw) * rotationX(pitch)`.
 */
export const local_to_global = _.Math({ x: Float, y: Float, z: Float }, (_,
    lx: Float, ly: Float, lz: Float,
    yaw: Float, pitch: Float,
) => {
    const yaw_radians = _.toRadians(yaw)
    const pitch_radians = _.toRadians(pitch)
    const sin_yaw = _.sine(yaw_radians)
    const cos_yaw = _.cosine(yaw_radians)
    const sin_pitch = _.sine(pitch_radians)
    const cos_pitch = _.cosine(pitch_radians)

    const depth = _.add(_.multiply(lz, cos_pitch), _.multiply(ly, sin_pitch))

    _.return({
        x: _.subtract(_.multiply(lx, cos_yaw), _.multiply(depth, sin_yaw)),
        y: _.subtract(_.multiply(ly, cos_pitch), _.multiply(lz, sin_pitch)),
        z: _.add(_.multiply(lx, sin_yaw), _.multiply(depth, cos_yaw)),
    })
})

export const trigger_bat_tag = 'player_motion.internal.crystal.trigger'

/** The persistent trigger bat, addressed by UUID in the `damage` command. */
export const trigger_bat = '2a7c365c-6c90-4fc3-85e8-ee1c0b1a12bc'

/** Fixed UUID for the persistent trigger bat, so it is always the same entity. */
export const trigger_bat_uuid = [712783452, 1821396931, -2048332260, 186258108]

const crystal = Data('storage', 'internal/crystal')
const crystal_vector = crystal.select('vector')

const trigger_advancement = Advancement('internal/crystal/trigger', {
    criteria: {
        requirement: {
            trigger: 'minecraft:player_hurt_entity',
            conditions: {
                entity: {
                    type: 'minecraft:entity_properties',
                    entity: 'this',
                    predicate: {
                        entity_type: 'minecraft:bat',
                        entity_tags: { all_of: [trigger_bat_tag] },
                    },
                },
            },
        },
    },
    rewards: { function: MCFunction('internal/crystal/launch', () => {
        trigger_advancement.revoke('@s')

        const resistance_modifier = 'player_motion:disable_knockback_resistance'

        section('Make the explosions harmless and the knockback unresisted', () => {
            h3('Force the explosion knockback resistance to zero, whatever else changed it')
            attribute('@s', 'minecraft:explosion_knockback_resistance').add(resistance_modifier, -1, 'add_multiplied_total')

            h3('Survival players would be hurt by the blasts, creative players are not, and a grounded creative player is still knocked back')
            gamemode('creative')
        })

        section('Move the player into empty sky so the blasts have nothing to destroy and nothing blocks them', () => {
            tp('@s', '~ ~10000 ~')
        })

        const crystal_eye = crystal.select('eye')
        const crystal_feet = crystal.select('feet')
        section('Measure the eye and feet positions the explosions are computed from', () => {
            h3('Probe the eye position with a marker, `anchored eyes` only shifts local coordinates, so step through `^ ^ ^`')
            const eye_tag = 'player_motion.internal.crystal.eye'
            execute.at('@s').anchored('eyes').positioned('^ ^ ^').run.summon('minecraft:marker', '~ ~ ~', { Tags: [eye_tag] })
            crystal_eye.set(Data('entity', Selector('@e', { type: 'minecraft:marker', tag: eye_tag, limit: 1 }), 'Pos'))
            kill(Selector('@e', { type: 'minecraft:marker', tag: eye_tag }))

            h3('The falloff is measured from the feet position')
            crystal_feet.set(Data('entity', '@s', 'Pos'))
        })

        const { dx, dy, dz, count } = crystal_offsets(
            crystal_vector.select('[0]'), crystal_vector.select('[1]'), crystal_vector.select('[2]'),
            crystal_eye.select('[1]'), crystal_feet.select('[1]'),
        )
        const { dxP, dyP, dzP } = { dxP: dx.data(), dyP: dy.data(), dzP: dz.data() }
        const crystals = dummy('#crystals')
        count.score(crystals)

        section('Detonate one crystal at a time at the solved offset, every blast adds to the player\'s motion', () => {
            _.while(crystals['>='](1), () => {
                crystals['-='](1)

                _.with([dxP, dyP, dzP], () => {
                    $.execute.at('@s').anchored('eyes').positioned('^ ^ ^').positioned($`~${dxP} ~${dyP} ~${dzP}`)
                        .run.summon('minecraft:end_crystal', '~ ~ ~', { UUID: NBT.intArray([-2011240449, -311144939, -1094793077, -197268005]) })
                })
                damage('881ee7ff-ed74-4e15-bebe-c88bf43deddb', 0)
            })
        })

        section('Restore the player', () => {
            tp('@s', '~ ~ ~')
            gamemode('survival')
            attribute('@s', 'minecraft:explosion_knockback_resistance').remove(resistance_modifier)
        })
    }) },
})

export const store_launch_vector = () => {
    h3('Store the input scores as the launch vector, in blocks/tick')
    crystal_vector.set([0, 0, 0])
    xyz.forEach((score, i) => execute
        .store.result(crystal_vector.select(`[${i}]`), 'double', 0.0001)
        .run.scoreboard.players.get(score))
}

export const local_launch = () => {
    exit_if_zero()
    store_launch_vector()
    const queue_launch = (x: DataPointClass, y: DataPointClass, z: DataPointClass) => {
        h3('Store the global launch vector')
        ;[x, y, z].forEach((value, i) => crystal_vector.select(`[${i}]`).set(value))

        h3('Apply the launch')
        damage(trigger_bat, 1, 'minecraft:player_attack').by('@s')
    }
    section('Convert the local launch vector into the global frame', () => {
        h3('Probe the context rotation with a Marker')
        tp(probe_marker, '~ ~ ~', '~ ~')

        const rotation = crystal.select('rotation')
        rotation.set(Data('entity', probe_marker, 'Rotation'))

        h3('Teleport the probe marker back to the world origin')
        execute.in('minecraft:overworld').run.tp(probe_marker, '0 0 0')

        h3('Rotate the launch vector by the context rotation')
        const { x, y, z } = local_to_global(
            crystal_vector.select('[0]'), crystal_vector.select('[1]'), crystal_vector.select('[2]'),
            rotation.select('[0]'), rotation.select('[1]'),
        )
        queue_launch(x.data(), y.data(), z.data())
    })
}

export const global_launch = () => {
    exit_if_zero()
    store_launch_vector()

    h3('Apply the launch')
    damage(trigger_bat, 1, 'minecraft:player_attack').by('@s')
}