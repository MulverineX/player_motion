import { _, attribute, damage, Data, execute, gamemode, Macro as $, MCFunction, Selector, tp, NBT, Float, Integer, type MCFunctionClass, UUID } from 'sandstone'
import { h3, numeric_resource_name, section, type Tuple } from '../util'
import { dummy, exit_if_zero, is_score_vector, marker, xyz, type DynamicVector, type LaunchVectorComponent } from '../shared'

type CrystalPlacement = {
    dx: number,
    dy: number,
    dz: number,
    count: number,
}

type CrystalPlacementContext = {
    eye_height: number,
    placement: CrystalPlacement,
}

const eye_heights = [1.62, 1.27, 0.4, 0.2] as const

function classify_eye_height(on_match: (index: number) => void) {
    for (let i = 1; i < eye_heights.length; i++) {
        const threshold = (eye_heights[i - 1] + eye_heights[i]) / 2
        execute.at('@s').anchored('eyes').positioned('^ ^ ^')
            .if.entity(Selector('@s', { distance: [null, threshold] }))
            .run(() => on_match(i))
    }
}

const crystal = UUID([-2011240449, -311144939, -1094793077, -197268005])

const storage = Data('storage', 'internal/crystal')
const vector_point = storage.select('vector')

const crystals = dummy('#crystals')
const placement = storage.select('placement')
const dx = placement.select('dx')
const dy = placement.select('dy')
const dz = placement.select('dz')

// Polymorphism funny
const summon_crystals = MCFunction('internal/summon_crystals', () => {
    _.doWhile(crystals['>='](1), () => {
        crystals['-='](1)

        _.with({ dx, dy, dz }, () => {
            $.execute.at('@s').anchored('eyes').positioned('^ ^ ^').positioned($`~${dx} ~${dy} ~${dz}`)
                .run.summon('minecraft:end_crystal', '~ ~ ~', { UUID: NBT.intArray(crystal.known) })
        })
        damage(crystal, 0)
    })
}, { addToSandstoneCore: false })

function trigger_crystal_launch(
    vx: LaunchVectorComponent = vector_point.select('[0]'),
    vy: LaunchVectorComponent = vector_point.select('[1]'),
    vz: LaunchVectorComponent = vector_point.select('[2]'),
    input_scale = 1,
) {
    const eye_height = storage.select('eye_height')

    section('Classify the player eye height from their eye position', () => {
        eye_height.set(NBT.float(eye_heights[0]))
        classify_eye_height((i) => eye_height.set(NBT.float(eye_heights[i])))
    })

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
    section('Calculate crystal placements', () => {
        const placements = _.Math({ dx: Float, dy: Float, dz: Float, count: Integer }, (_,
            vx: Float, vy: Float, vz: Float,
            eye_height: Float,
            input_scale: Float,
        ) => {
            const x = _.multiply([vx, input_scale])
            const y = _.multiply([vy, input_scale])
            const z = _.multiply([vz, input_scale])

            const power = _.vectorLength(x, y, z)

            const max_power = _.subtract(_.float(1), _.divide(_.add(eye_height, 0.5), 12))
            const count = _.integer(_.ceil(_.divide(power, max_power)))
            const crystal_power = _.divide(power, _.float(count))
            const feet_distance = _.multiply(_.subtract(_.float(1), crystal_power), 12)

            const horizontal_sq = _.divide(
                _.add(_.multiply(x, x), _.multiply(z, z)),
                _.multiply(power, power),
            )
            const eye_distance = _.add(
                _.multiply(_.divide(y, power), eye_height),
                _.sqrt(_.subtract(
                    _.multiply(feet_distance, feet_distance),
                    _.multiply(_.multiply(eye_height, eye_height), horizontal_sq),
                )),
            )

            const scale = _.divide(eye_distance, power)

            _.return({
                dx: _.multiply(scale, x).negate(),
                dy: _.multiply(scale, y).negate(),
                dz: _.multiply(scale, z).negate(),
                count,
            })
        })(
            vx, vy, vz,
            eye_height,
            input_scale,
        )
        placements.dx.data(dx)
        placements.dy.data(dy)
        placements.dz.data(dz)
        placements.count.score(crystals)
    })

    const resistance_modifier = 'player_motion:disable_knockback_resistance'

    section('Make the explosions harmless and the knockback unresisted', () => {
        h3('Force the explosion knockback resistance to zero, whatever else changed it')
        attribute('@s', 'minecraft:explosion_knockback_resistance').add(resistance_modifier, -1, 'add_multiplied_total')

        h3('Survival players would be hurt by the blasts, creative players are not, and a grounded creative player is still knocked back')
        gamemode('creative')
    })

    h3('Move the player into empty sky so the blasts have nothing to destroy and nothing blocks them')
    tp('@s', '~ ~10000 ~')

    section('Detonate one crystal at a time at the solved offset, every blast adds to the player\'s motion', summon_crystals.inline)

    section('Restore the player', () => {
        tp('@s', '~ ~ ~')
        gamemode('survival')
        attribute('@s', 'minecraft:explosion_knockback_resistance').remove(resistance_modifier)
    })
}

const static_global_vector_crystals = new Map<string, { contexts: CrystalPlacementContext[], functions: MCFunctionClass[] }>()

export const launch_static_global_inputs = (vector: Tuple<number, 3>) => {
    const key = vector.join(',')
    let cached = static_global_vector_crystals.get(key)
    if (!cached) {
        const [vx, vy, vz] = vector
        const power = Math.sqrt(vx * vx + vy * vy + vz * vz)

        if (power === 0) {
            return eye_heights.map((eye_height) => ({
                eye_height,
                placement: { dx: 0, dy: 0, dz: 0, count: 0 },
            }))
        }

        const horizontal_sq = (vx * vx + vz * vz) / (power * power)

        const contexts = eye_heights.map((eye_height) => {
            const max_power = 1 - (eye_height + 0.5) / 12
            const count = Math.ceil(power / max_power)
            const crystal_power = power / count
            const feet_distance = 12 * (1 - crystal_power)
            const eye_distance = (vy / power) * eye_height + Math.sqrt(Math.max(0,
                feet_distance * feet_distance - eye_height * eye_height * horizontal_sq))
            const scale = eye_distance / power

            return {
                eye_height,
                placement: {
                    dx: -scale * vx,
                    dy: -scale * vy,
                    dz: -scale * vz,
                    count,
                },
            }
        })
        const functions = contexts.map(({ eye_height, placement }) => MCFunction(
            `internal/static_crystal/${numeric_resource_name(vector)}/${numeric_resource_name([eye_height])}`,
            () => {
                const offset = `~${placement.dx} ~${placement.dy} ~${placement.dz}` as const
                for (let i = 0; i < placement.count; i++) {
                    execute.at('@s').anchored('eyes').positioned('^ ^ ^').positioned(offset)
                        .run.summon('minecraft:end_crystal', '~ ~ ~', { UUID: NBT.intArray(crystal.known) })
                    damage(crystal, 0)
                }
            }
        ))
        cached = { contexts, functions }
        static_global_vector_crystals.set(key, cached)
    }
    const resistance_modifier = 'player_motion:disable_knockback_resistance'

    h3('Classify the player eye-height context')
    const eye_context = dummy('#eye_height')
    eye_context.set(0)
    classify_eye_height((i) => eye_context.set(i))

    attribute('@s', 'minecraft:explosion_knockback_resistance').add(resistance_modifier, -1, 'add_multiplied_total')
    gamemode('creative')
    tp('@s', '~ ~10000 ~')

    cached.functions.forEach((fn, i) => {
        execute.if.score(eye_context, 'matches', `${i}`).run(() => fn())
    })

    tp('@s', '~ ~ ~')
    gamemode('survival')
    attribute('@s', 'minecraft:explosion_knockback_resistance').remove(resistance_modifier)
}

function launch_local_inputs(
    lx: LaunchVectorComponent = vector_point.select('[0]'),
    ly: LaunchVectorComponent = vector_point.select('[1]'),
    lz: LaunchVectorComponent = vector_point.select('[2]'),
    input_scale = 1,
) {
    section('Convert the local launch vector into the global frame', () => {
        h3('Probe the context rotation with a Marker')
        tp(marker, '~ ~ ~', '~ ~')

        const rotation = storage.select('rotation')
        rotation.set(Data('entity', marker, 'Rotation'))

        h3('Teleport the probe marker back to the world origin')
        execute.in('minecraft:overworld').run.tp(marker, '0 0 0')

        h3('Rotate the launch vector by the context rotation')
        const { x, y, z } = _.Math({ x: Float, y: Float, z: Float }, (_,
            lx: Float, ly: Float, lz: Float,
            yaw: Float, pitch: Float,
            scale: Float,
        ) => {
            const vx = _.multiply([lx, scale])
            const vy = _.multiply([ly, scale])
            const vz = _.multiply([lz, scale])

            const yaw_radians = _.toRadians(yaw)
            const pitch_radians = _.toRadians(pitch)
            const sin_yaw = _.sine(yaw_radians)
            const cos_yaw = _.cosine(yaw_radians)
            const sin_pitch = _.sine(pitch_radians)
            const cos_pitch = _.cosine(pitch_radians)

            const depth = _.add(_.multiply(vz, cos_pitch), _.multiply(vy, sin_pitch))

            _.return({
                x: _.subtract(_.multiply(vx, cos_yaw), _.multiply(depth, sin_yaw)),
                y: _.subtract(_.multiply(vy, cos_pitch), _.multiply(vz, sin_pitch)),
                z: _.add(_.multiply(vx, sin_yaw), _.multiply(depth, cos_yaw)),
            })
        })(
            lx, ly, lz,
            rotation.select('[0]'), rotation.select('[1]'),
            input_scale,
        )
        x.data(vector_point.select('[0]'))
        y.data(vector_point.select('[1]'))
        z.data(vector_point.select('[2]'))
    })
    trigger_crystal_launch()
}

export const launch_inputs = (vector: DynamicVector | Tuple<number, 3>, plane: 'local' | 'global' = 'global') => {
    const input_scale = is_score_vector(vector) ? 0.0001 : 1

    if (plane === 'local') {
        launch_local_inputs(vector[0], vector[1], vector[2], input_scale)
        return
    }

    trigger_crystal_launch(vector[0], vector[1], vector[2], input_scale)
}

export const local_launch = () => {
    exit_if_zero()
    launch_local_inputs(xyz[0], xyz[1], xyz[2], 0.0001)
}

export const global_launch = () => {
    exit_if_zero()
    trigger_crystal_launch(xyz[0], xyz[1], xyz[2], 0.0001)
}