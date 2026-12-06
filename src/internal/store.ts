import { _, execute, MCFunction, scoreboard } from 'sandstone'
import { h3 } from '../util'
import { launch, store } from './scores'

const store_axis = (axis: 'x' | 'y' | 'z') => {
    const value = launch[{ x: 0, y: 1, z: 2 }[axis]]
    const bits = Array.from({ length: 32 }, (_, index) => store(`#${axis}.${index}`))

    h3('Reset every bit of the score tree')
    let reset = execute.store.result.score(bits[0])
    for (const bit of bits.slice(1)) {
        reset = reset.store.result.score(bit)
    }
    reset.run.scoreboard.players.set(bits[32 - 1], 0)

    h3('If the component is zero, there is nothing to store')
    _.if(value['=='](0)).return(1)

    h3('If the component is negative, shift it into the positive range and set the sign bit')
    execute
        .store.success(bits[32 - 1])
        .if.score(value, 'matches', '..-1')
        .run.scoreboard.players.add(value, 2147483647)

    h3('Take the bits of the component, from the most significant one down to the least significant one')
    for (let index = 32 - 2; index >= 1; index--) {
        execute
            .store.success(bits[index])
            .if.score(value, 'matches', `${2 ** index}..`)
            .run.scoreboard.players.remove(value, 2 ** index)
    }

    h3('The least significant bit is whatever is left of the component')
    _.if(value['>='](1), () => {
        scoreboard.players.set(bits[0], 1)
    })
}

export const store_x = MCFunction('internal/store/x', () => {
    store_axis('x')
})

export const store_y = MCFunction('internal/store/y', () => {
    store_axis('y')
})

export const store_z = MCFunction('internal/store/z', () => {
    store_axis('z')
})
