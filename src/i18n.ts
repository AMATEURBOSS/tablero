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
  copy: 'Copy link', copied: 'Link copied', link: 'Link', shareText: 'Play backgammon with me:',
  roll: 'Roll', undo: 'Undo', done: 'Done', play: 'Pick a checker', noMoves: 'No legal moves', rolling: 'Your turn to roll',
  plays: '{0} is moving', rolls: '{0} to roll', rollOne: 'Roll one die. The higher one starts.', rollOneFor: '{0} rolls one die', waitRoll: 'Waiting for {0} to roll', tie: 'Tie! Both rolled {0}. Roll again.',
  youStart: 'You go first', starts: '{0} goes first', choosing: '{0} goes first and is choosing', keepRoll: 'Play {0}', rollAgain: 'Roll again',
  resign: 'Give up', resignAsk: 'Give up this game?', keepPlaying: 'Keep playing',
  wins: '{0} wins', youWin: 'You win!', single: '1 point', gammon: 'Gammon, 2 points', backgammon: 'Backgammon, 3 points',
  resigned: 'by resignation', rematch: 'Rematch', joinRematch: 'Join the rematch', again: 'Play again', lobby: 'Back to lobby',
  expired: 'This game ended because nobody moved for 7 days.', notFound: 'This game no longer exists.',
  moves: 'Moves', noMovesYet: 'Moves will show here.', pips: '{0} pips', online: 'online', offline: 'away',
  you: 'You', player: 'Player', wl: 'Won–lost', points: 'Points', gammons: 'Gammons',
  newGroup: 'New group', groupName: 'Group name', groupHint: 'For example: Family, Work friends', createGroup: 'Create group',
  firstGroup: 'Create your first group', firstGroupText: 'You play inside groups. Only the people in a group can see its players, games and scores. Got an invite link? Open it and you will join that group.',
  invitePeople: 'Invite and manage', inviteToGroup: 'Invite people', inviteToGroupText: 'Anyone with this link can join {0}.', groupShareText: 'Join my group "{0}" to play backgammon:',
  members: 'Players', owner: 'owner', remove: 'Remove', removeAsk: 'Remove {0}? The invite link will change too.', rename: 'Rename', save: 'Save',
  reset: 'Reset scores', resetText: 'Everyone in {0} starts again from zero.', resetAsk: 'Set all scores in {0} to zero? This cannot be undone.', resetDone: 'Scores are back to zero.',
  newLink: 'Make a new link', newLinkText: 'The old link stops working. People already in the group stay.', newLinkAsk: 'Replace the invite link?', newLinkDone: 'The old link no longer works.',
  leave: 'Leave group', leaveAsk: 'Leave {0}? You will no longer see its players, games or scores.', leaveLastAsk: 'You are the only player in {0}. Leaving deletes the group and its scores.', yes: 'Yes, continue',
  joinGroupTitle: 'Join {0}?', joinGroupText: '{0} runs this group. Its players will see your name, games and scores in it.', joinGroup: 'Join group', badLink: 'This invite link no longer works. Ask for a new one.',
  invitesYou: '{0} invites you to play', alsoJoins: 'You will also join the group {0}.', invited: 'You have an invitation. Create an account or sign in to open it.', whatsapp: 'Send by WhatsApp', back: 'Back',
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
  copy: 'Copiar enlace', copied: 'Enlace copiado', link: 'Enlace', shareText: 'Juega backgammon conmigo:',
  roll: 'Tirar', undo: 'Deshacer', done: 'Listo', play: 'Elige una ficha', noMoves: 'No hay jugadas posibles', rolling: 'Te toca tirar',
  plays: '{0} está jugando', rolls: 'Le toca tirar a {0}', rollOne: 'Tira un dado. El más alto empieza.', rollOneFor: '{0} tira un dado', waitRoll: 'Esperando a que tire {0}', tie: '¡Empate! Los dos sacaron {0}. Tiren otra vez.',
  youStart: 'Tú empiezas', starts: 'Empieza {0}', choosing: 'Empieza {0} y está eligiendo', keepRoll: 'Jugar {0}', rollAgain: 'Tirar otra vez',
  resign: 'Rendirme', resignAsk: '¿Rendirte en esta partida?', keepPlaying: 'Seguir jugando',
  wins: 'Gana {0}', youWin: '¡Ganaste!', single: '1 punto', gammon: 'Gammon, 2 puntos', backgammon: 'Backgammon, 3 puntos',
  resigned: 'por abandono', rematch: 'Revancha', joinRematch: 'Aceptar la revancha', again: 'Jugar otra vez', lobby: 'Volver al inicio',
  expired: 'Esta partida terminó porque nadie jugó en 7 días.', notFound: 'Esta partida ya no existe.',
  moves: 'Jugadas', noMovesYet: 'Aquí verás las jugadas.', pips: '{0} pips', online: 'en línea', offline: 'ausente',
  you: 'Tú', player: 'Jugador', wl: 'G–P', points: 'Puntos', gammons: 'Gammons',
  newGroup: 'Nuevo grupo', groupName: 'Nombre del grupo', groupHint: 'Por ejemplo: Familia, Amigos del trabajo', createGroup: 'Crear grupo',
  firstGroup: 'Crea tu primer grupo', firstGroupText: 'Se juega dentro de grupos. Solo quienes están en un grupo ven a sus jugadores, partidas y marcador. ¿Te mandaron un enlace? Ábrelo y entrarás a ese grupo.',
  invitePeople: 'Invitar y administrar', inviteToGroup: 'Invita a jugadores', inviteToGroupText: 'Quien tenga este enlace puede entrar a {0}.', groupShareText: 'Únete a mi grupo "{0}" para jugar backgammon:',
  members: 'Jugadores', owner: 'administra', remove: 'Quitar', removeAsk: '¿Quitar a {0}? El enlace de invitación también cambiará.', rename: 'Cambiar nombre', save: 'Guardar',
  reset: 'Reiniciar marcador', resetText: 'Todos en {0} empiezan otra vez desde cero.', resetAsk: '¿Poner en cero todo el marcador de {0}? No se puede deshacer.', resetDone: 'El marcador está en cero.',
  newLink: 'Crear otro enlace', newLinkText: 'El enlace anterior deja de funcionar. Quienes ya están en el grupo se quedan.', newLinkAsk: '¿Reemplazar el enlace de invitación?', newLinkDone: 'El enlace anterior ya no funciona.',
  leave: 'Salir del grupo', leaveAsk: '¿Salir de {0}? Ya no verás a sus jugadores, partidas ni marcador.', leaveLastAsk: 'Eres la única persona en {0}. Si sales, se borran el grupo y su marcador.', yes: 'Sí, continuar',
  joinGroupTitle: '¿Entrar a {0}?', joinGroupText: '{0} administra este grupo. Sus jugadores verán tu nombre, y tus partidas y puntos en él.', joinGroup: 'Entrar al grupo', badLink: 'Este enlace ya no funciona. Pide uno nuevo.',
  invitesYou: '{0} te invita a jugar', alsoJoins: 'También entrarás al grupo {0}.', invited: 'Tienes una invitación. Crea una cuenta o entra para abrirla.', whatsapp: 'Mandar por WhatsApp', back: 'Volver',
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
/** The group whose lobby is open. */
export const chosenGroup = setting<string>('tablero-group', '')
export const sound = setting<'on' | 'off'>('tablero-sound', 'on')

export function useT() {
  const l = lang.use()
  return (key: Key, ...args: (string | number)[]) =>
    (l === 'es' ? es : en)[key].replace(/\{(\d)\}/g, (_, i) => String(args[+i]))
}
