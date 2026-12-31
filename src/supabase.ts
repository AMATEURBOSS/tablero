import { createClient } from '@supabase/supabase-js'
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config'
import type { Opening, Phase, Side, Step } from './engine'

export const ready = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY)
export const supabase = createClient(SUPABASE_URL || 'http://localhost', SUPABASE_PUBLISHABLE_KEY || 'none', {
  auth: { detectSessionInUrl: false },
})

export type Profile = { id: string; name: string }
export type Group = { id: string; name: string; owner: string | null; invite_code: string; score_from: string; seasons: boolean }
export type GameRow = {
  id: string
  group_id: string
  status: 'waiting' | 'active' | 'finished' | 'expired'
  created_by: string
  invited: string | null
  white: string | null
  black: string | null
  board: number[]
  turn: Side
  dice: number[] | null
  phase: Phase
  opening: Opening
  move_count: number
  match_to: number
  score: [number, number]
  cube_on: boolean
  cube_free: boolean
  cube: number
  cube_owner: Side | 0
  crawford: boolean
  turn_limit: number | null
  turn_started: string
  winner: string | null
  points: number | null
  resigned: boolean
  rematch_id: string | null
  updated_at: string
}
export type MoveRow = { n: number; side: Side; dice: number[]; steps: (Step & { hit: boolean })[] }
export type HeadToHead = { them: string; wins: number; losses: number; points_for: number; points_against: number }
export type Champion = { month: string; winner: string; points: number }
export type Score = Profile & { wins: number; losses: number; gammons: number; points: number }

/** Calls one of the functions in supabase/schema.sql and throws if it fails. */
export async function call<T = void>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error
  return data as T
}
