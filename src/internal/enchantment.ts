import { Enchantment } from 'sandstone'
import { launch_reset } from './launch/reset'

type LocationChanged = NonNullable<
    NonNullable<Parameters<typeof Enchantment>[1]['effects']>['minecraft:location_changed']
>[number]

const axes = [
    { axis: 'x', direction: [1, 0, 0] },
    { axis: 'y', direction: [0, 1, 0] },
    { axis: 'z', direction: [0, 0, 1] },
] as const

/** One impulse per bit of every component, from the most significant bit down to the least significant one. */
const bit_impulses = axes.flatMap(({ axis, direction }) =>
    Array.from({ length: 32 }, (_, index) => {
        const bit = 32 - 1 - index
        const sign = bit === 32 - 1 ? -1 : 1

        return {
            requirements: {
                type: 'int_value_check',
                value: {
                    type: 'score',
                    target: {
                        type: 'fixed',
                        name: `#${axis}.${bit}`,
                    },
                    score: 'player_motion.internal.store',
                },
                test: 1,
            },
            effect: {
                type: 'apply_impulse',
                direction: [...direction],
                coordinate_scale: [1, 1, 1],
                magnitude: sign * (2 ** bit) / 10_000,
            },
        } as LocationChanged
    })
)

export const apply_impulse = Enchantment('internal/apply_impulse', {
    description: '',
    supported_items: ['saddle'],
    weight: 1,
    max_level: 1,
    min_cost: {
        base: 0,
        per_level_above_first: 0,
    },
    max_cost: {
        base: 0,
        per_level_above_first: 0,
    },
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
