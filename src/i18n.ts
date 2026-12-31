import { useSyncExternalStore } from 'react'

const en = {
  tagline: 'Backgammon for family and friends',
  signIn: 'Sign in', signUp: 'Create account', signOut: 'Sign out',
  haveAccount: 'I already have an account', needAccount: 'I need an account',
  name: 'Your name', email: 'Email', password: 'Password', passwordHint: 'At least 6 characters',
  local: 'Play on this device', localHint: 'Two people, one screen. Not scored.',
  notSetUp: 'Online play is not connected yet. Add your Supabase details in src/config.ts.',
  newGame: 'New game', yourGames: 'Your games', openGames: 'Waiting for a player', scores: 'Scores', watch: 'Being played now',
  noGames: 'No games yet. Start one and send the link to someone.',
  noScores: 'Finish a game to see scores here.',
  yourTurn: 'Your turn', theirTurn: '{0} to play', waitingFor: 'Waiting for {0}', waitingAnyone: 'Waiting for someone to join',
  join: 'Join', open: 'Open', watchGame: 'Watch', cancel: 'Cancel', rematchFrom: '{0} wants a rematch',
  inviteTitle: 'Invite someone', inviteText: 'Send this link. The game starts when they join.',
  copy: 'Copy link', copied: 'Link copied', share: 'Share link', shareText: 'Play backgammon with me',
  roll: 'Roll', undo: 'Undo', done: 'Done', play: 'Pick a checker', noMoves: 'No legal moves', rolling: 'Your turn to roll',
  plays: '{0} is moving', rolls: '{0} to roll', rollOne: 'Roll one die. The higher one starts.', rollOneFor: '{0} rolls one die', waitRoll: 'Waiting for {0} to roll', tie: 'Tie! Both rolled {0}. Roll again.',
  youStart: 'You go first', starts: '{0} goes first', choosing: '{0} goes first and is choosing', keepRoll: 'Play {0}', rollAgain: 'Roll again',
  resign: 'Give up', resignAsk: 'Give up this game?', keepPlaying: 'Keep playing',
  wins: '{0} wins', youWin: 'You win!', single: '1 point', gammon: 'Gammon, 2 points', backgammon: 'Backgammon, 3 points',
  resigned: 'by resignation', rematch: 'Rematch', joinRematch: 'Join the rematch', again: 'Play again', lobby: 'Back to lobby',
  expired: 'This game ended because nobody moved for 7 days.', notFound: 'This game no longer exists.',
  moves: 'Moves', noMovesYet: 'Moves will show here.', pips: '{0} pips', online: 'online', offline: 'away',
  you: 'You', player: 'Player', wl: 'Won–lost', points: 'Points', gammons: 'Gammons',
  light: 'White', dark: 'Red', sound: 'Sound', off: 'off', bar: 'Bar', point: 'Point {0}', bearOff: 'Bear off',
  error: 'That did not work. Check your connection and try again.', cannotJoin: 'Someone already joined this game.',
  badLogin: 'That email and password do not match.', reconnect: 'Reconnecting…', loading: 'Loading…',
  confirmEmail: 'Check your email to confirm the account, then sign in.', forgot: 'Forgot your password? Ask whoever runs this game.',
}
const es: typeof en = {
  tagline: 'Backgammon para familia y amigos',
  signIn: 'Entrar', signUp: 'Crear cuenta', signOut: 'Salir',
  haveAccount: 'Ya tengo cuenta', needAccount: 'Necesito una cuenta',
  name: 'Tu nombre', email: 'Correo', password: 'Contraseña', passwordHint: 'Mínimo 6 caracteres',
  local: 'Jugar en este dispositivo', localHint: 'Dos personas, una pantalla. No cuenta para el marcador.',
  notSetUp: 'El juego en línea aún no está conectado. Agrega tus datos de Supabase en src/config.ts.',
  newGame: 'Nueva partida', yourGames: 'Tus partidas', openGames: 'Esperando jugador', scores: 'Marcador', watch: 'En juego ahora',
  noGames: 'Aún no hay partidas. Crea una y mándale el enlace a alguien.',
  noScores: 'Termina una partida para ver el marcador.',
  yourTurn: 'Te toca', theirTurn: 'Le toca a {0}', waitingFor: 'Esperando a {0}', waitingAnyone: 'Esperando a que alguien se una',
  join: 'Unirme', open: 'Abrir', watchGame: 'Ver', cancel: 'Cancelar', rematchFrom: '{0} quiere la revancha',
  inviteTitle: 'Invita a alguien', inviteText: 'Manda este enlace. La partida empieza cuando se una.',
  copy: 'Copiar enlace', copied: 'Enlace copiado', share: 'Compartir enlace', shareText: 'Juega backgammon conmigo',
  roll: 'Tirar', undo: 'Deshacer', done: 'Listo', play: 'Elige una ficha', noMoves: 'No hay jugadas posibles', rolling: 'Te toca tirar',
  plays: '{0} está jugando', rolls: 'Le toca tirar a {0}', rollOne: 'Tira un dado. El más alto empieza.', rollOneFor: '{0} tira un dado', waitRoll: 'Esperando a que tire {0}', tie: '¡Empate! Los dos sacaron {0}. Tiren otra vez.',
  youStart: 'Tú empiezas', starts: 'Empieza {0}', choosing: 'Empieza {0} y está eligiendo', keepRoll: 'Jugar {0}', rollAgain: 'Tirar otra vez',
  resign: 'Rendirme', resignAsk: '¿Rendirte en esta partida?', keepPlaying: 'Seguir jugando',
  wins: 'Gana {0}', youWin: '¡Ganaste!', single: '1 punto', gammon: 'Gammon, 2 puntos', backgammon: 'Backgammon, 3 puntos',
  resigned: 'por abandono', rematch: 'Revancha', joinRematch: 'Aceptar la revancha', again: 'Jugar otra vez', lobby: 'Volver al inicio',
  expired: 'Esta partida terminó porque nadie jugó en 7 días.', notFound: 'Esta partida ya no existe.',
  moves: 'Jugadas', noMovesYet: 'Aquí verás las jugadas.', pips: '{0} pips', online: 'en línea', offline: 'ausente',
  you: 'Tú', player: 'Jugador', wl: 'G–P', points: 'Puntos', gammons: 'Gammons',
  light: 'Blancas', dark: 'Rojas', sound: 'Sonido', off: 'fuera', bar: 'Barra', point: 'Punto {0}', bearOff: 'Sacar ficha',
  error: 'No funcionó. Revisa tu conexión e inténtalo de nuevo.', cannotJoin: 'Alguien ya se unió a esta partida.',
  badLogin: 'El correo y la contraseña no coinciden.', reconnect: 'Reconectando…', loading: 'Cargando…',
  confirmEmail: 'Revisa tu correo para confirmar la cuenta y luego entra.', forgot: '¿Olvidaste tu contraseña? Pídele ayuda a quien administra el juego.',
}
export type Key = keyof typeof en
type Lang = 'en' | 'es'

const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

/** A small remembered setting that every component can follow. */
function setting<T extends string>(key: string, initial: T) {
  let value = (read(key) as T) || initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(v: T) { value = v; write(key, v); listeners.forEach(l => l()) },
    use: () => useSyncExternalStore(l => (listeners.add(l), () => listeners.delete(l)), () => value),
  }
}
export const lang = setting<Lang>('tablero-lang', navigator.language.startsWith('es') ? 'es' : 'en')
export const sound = setting<'on' | 'off'>('tablero-sound', 'on')

export function useT() {
  const l = lang.use()
  return (key: Key, ...args: (string | number)[]) =>
    (l === 'es' ? es : en)[key].replace(/\{(\d)\}/g, (_, i) => String(args[+i]))
}
