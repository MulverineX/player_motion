import { Objective } from 'sandstone'

export const dummy = Objective.create('internal.dummy')

export const store = Objective.create('internal.store')

export const gamemode_scores = Objective.create('internal.gamemode')

export const launch = [dummy('#x'), dummy('#y'), dummy('#z')] as const
