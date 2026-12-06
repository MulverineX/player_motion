import { forceload, MCFunction } from 'sandstone'

MCFunction('internal/init', () => {
    forceload.remove([0, 0])
    forceload.add([0, 0])
}, { runOnLoad: true })
