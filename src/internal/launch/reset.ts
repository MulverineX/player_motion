import { item, MCFunction } from 'sandstone'
import { h3 } from '../../util'

export const launch_reset = MCFunction('internal/launch/reset', () => {
    h3('Per Smithed specification, clear saddle slot after use rather than just removing the enchantment')
    item.replace.entity('@s', 'saddle').with('minecraft:air')
})
