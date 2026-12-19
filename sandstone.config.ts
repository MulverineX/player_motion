import type { SandstoneConfig } from 'sandstone'

export default {
  name: 'player_motion',
  packs: {
    datapack: {
      description: [ 'A ', { text: 'Sandstone', color: 'gold' }, ' datapack.' ],
      packFormat: 121,
    }
  },
  onConflict: {
    default: 'warn',
  },
  namespace: 'player_motion',
  packUid: '2zRU06oa',
  mcmeta: 'latest',
  saveOptions: {},
  connect: {
    host: {
      type: 'integrated',
      mods: {
        packtest: false,
        commandcrafter: false,
        additionalMods: [{
          url: 'https://github.com/sandstone-mc/packtest-mod/releases/download/2.9.0/packtest-2.9.0.jar'
        }]
      }
    }
  }
} as SandstoneConfig
