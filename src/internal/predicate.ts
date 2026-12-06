import { Predicate } from 'sandstone'

export const falling_creative_player = Predicate('internal/falling_creative_player', {
    type: 'minecraft:entity_properties',
    entity: 'this',
    predicate: {
        flags: {
            is_on_ground: false,
            is_flying: false,
        },
    },
})
