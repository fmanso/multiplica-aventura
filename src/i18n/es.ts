/**
 * Todos los textos visibles y hablados para el jugador viven aquí (es-ES).
 * Tono cercano y tranquilo, tuteo, vocabulario sencillo, nunca regañar.
 * Los números van en cifras en pantalla y en palabras al hablarlos.
 */

const numberWords = [
  'cero',
  'uno',
  'dos',
  'tres',
  'cuatro',
  'cinco',
  'seis',
  'siete',
  'ocho',
  'nueve',
  'diez',
  'once',
  'doce',
  'trece',
  'catorce',
  'quince',
  'dieciséis',
  'diecisiete',
  'dieciocho',
  'diecinueve',
  'veinte',
  'veintiuno',
  'veintidós',
  'veintitrés',
  'veinticuatro',
  'veinticinco',
  'veintiséis',
  'veintisiete',
  'veintiocho',
  'veintinueve',
  'treinta',
] as const;

const tensWords = [
  '',
  '',
  'veinte',
  'treinta',
  'cuarenta',
  'cincuenta',
  'sesenta',
  'setenta',
  'ochenta',
  'noventa',
] as const;

export function numberWord(n: number): string {
  if (!Number.isInteger(n) || n < 0) return String(n);
  if (n < numberWords.length) return numberWords[n];
  if (n < 100) {
    const tens = Math.floor(n / 10);
    const ones = n % 10;
    if (ones === 0) return tensWords[tens];
    return `${tensWords[tens]} y ${numberWords[ones]}`;
  }
  if (n === 100) return 'cien';
  return String(n);
}

function cap(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function countList(to: number): string {
  const upTo = Math.max(1, Math.min(Math.floor(to), 100));
  const words: string[] = [];
  for (let n = 1; n <= upTo; n += 1) words.push(numberWord(n));
  return words.join(', ');
}

function groupsPhrase(a: number, b: number): string {
  return `${a === 1 ? 'Un grupo' : `${cap(numberWord(a))} grupos`} de ${numberWord(b)}…`;
}

function groupsLower(a: number, b: number): string {
  return `${a === 1 ? 'un grupo' : `${numberWord(a)} grupos`} de ${numberWord(b)}…`;
}

/** "Tres cajitas de cuatro huevos…" / "Una cajita de un huevo…" */
function cajasPhrase(a: number, b: number): string {
  const cajas = a === 1 ? 'Una cajita' : `${cap(numberWord(a))} cajitas`;
  const huevos = b === 1 ? 'un huevo' : `${numberWord(b)} huevos`;
  return `${cajas} de ${huevos}…`;
}

function filasPhrase(a: number, b: number): string {
  const rows = a === 1 ? 'Una fila' : `${cap(numberWord(a))} filas`;
  const cols = b === 1 ? 'una columna' : `${numberWord(b)} columnas`;
  return `${rows} de ${cols}`;
}

export interface DragonCopy {
  /** Nombre corto del dragón, ligado a su tabla (p. ej. "Trío"). */
  name: string;
  /** Cómo se presenta al dragón (p. ej. "el de los tríos"). */
  nickname: string;
  eggName: string;
  /** Una línea para la ficha de la guardería. */
  description: string;
  /** Su "poder" de carta coleccionable (p. ej. "El dragón que agrupa de 3 en 3."). */
  power: string;
}

/** Los diez dragones, uno por tabla ×1..×10. */
export const dragonCopies: Record<number, DragonCopy> = {
  1: {
    name: 'Unito',
    nickname: 'el de los unos',
    eggName: 'Huevo de los unos',
    description: 'Un dragón pequeñito que siempre va de uno en uno.',
    power: 'El dragón que suma de 1 en 1.',
  },
  2: {
    name: 'Dosito',
    nickname: 'el de los doses',
    eggName: 'Huevo de los doses',
    description: 'Dos cuernos, dos alas y muchas ganas de jugar en parejas.',
    power: 'El dragón que reparte en parejas de 2.',
  },
  3: {
    name: 'Trío',
    nickname: 'el de los tríos',
    eggName: 'Huevo de los tríos',
    description: 'Le encanta agrupar sus huevos de tres en tres.',
    power: 'El dragón que agrupa de 3 en 3.',
  },
  4: {
    name: 'Cuatrito',
    nickname: 'el de los cuatros',
    eggName: 'Huevo de los cuatros',
    description: 'Cuatro púas en el lomo y un corazón enorme.',
    power: 'El dragón que forma escuadrones de 4.',
  },
  5: {
    name: 'Cinquito',
    nickname: 'el de los cincos',
    eggName: 'Huevo de los cincos',
    description: 'Su cola brilla como una estrella de cinco puntas.',
    power: 'El dragón que cuenta de 5 en 5.',
  },
  6: {
    name: 'Seisito',
    nickname: 'el de los seises',
    eggName: 'Huevo de los seises',
    description: 'Tiene seis lunares y cuenta de seis en seis.',
    power: 'El dragón que junta 6 lunares en cada vuelo.',
  },
  7: {
    name: 'Sietito',
    nickname: 'el de los sietes',
    eggName: 'Huevo de los sietes',
    description: 'Unas alas enormes para planear por siete colinas.',
    power: 'El dragón que planea en grupos de 7.',
  },
  8: {
    name: 'Ochito',
    nickname: 'el de los ochos',
    eggName: 'Huevo de los ochos',
    description: 'Dos orejas redondas que todo lo escuchan.',
    power: 'El dragón que reparte de 8 en 8.',
  },
  9: {
    name: 'Nuevito',
    nickname: 'el de los nueves',
    eggName: 'Huevo de los nueves',
    description: 'Su cuerno en espiral brilla como una nube.',
    power: 'El dragón que enrosca 9 huevos en espiral.',
  },
  10: {
    name: 'Diezito',
    nickname: 'el de los dieces',
    eggName: 'Huevo de los dieces',
    description: 'Lleva una corona dorada y cuenta hasta diez.',
    power: 'El dragón que corona grupos de 10.',
  },
};

export const es = {
  meta: {
    title: 'Multiplica Aventura',
    description: 'Un juego tranquilo para aprender las tablas de multiplicar cuidando huevos de dragón.',
  },
  numbers: numberWords,
  common: {
    homeAriaLabel: 'Volver al inicio',
    settings: 'Ajustes',
    settingsAriaLabel: 'Abrir ajustes',
    mute: 'Silenciar',
    unmute: 'Activar sonido',
    muteAriaLabel: 'Silenciar la voz y los sonidos',
    unmuteAriaLabel: 'Activar la voz y los sonidos',
    next: 'Siguiente',
    nextAriaLabel: 'Siguiente',
    listen: 'Oír',
    skip: 'Saltar',
    skipAriaLabel: 'Saltar la explicación',
    close: 'Cerrar',
  },
  home: {
    title: 'Multiplica Aventura',
    tagline: 'Cuida dragones y aprende a multiplicar',
    play: 'Jugar',
    playAriaLabel: 'Jugar: elegir una tabla de multiplicar',
    playSub: 'Elige tu dragón',
    nursery: 'Mi guardería',
    nurseryAriaLabel: (dragons: number) => `Abrir mi guardería: ${dragons} de 10 dragones`,
    nurseryCount: (dragons: number) => `${dragons} de 10 dragones`,
    nextRecommended: (table: number, name: string) => `Siguiente recomendado: × ${table} · ${name}`,
    allHatched: '¡Ya tienes los 10 dragones! Elige la tabla que quieras.',
  },
  map: {
    title: 'Elige tu dragón',
    subtitle: 'Toca una tabla para jugar',
    collectionPill: '10 tablas',
    dragonsPill: (dragons: number) => `${dragons} de 10 dragones`,
    listAria: 'Mapa de tablas de multiplicar, en orden recomendado',
    recommended: 'Siguiente recomendado',
    tableChip: (table: number) => `× ${table}`,
    stateEgg: (ready: number) => (ready === 0 ? 'Por nacer' : `${ready} de 10 huevos listos`),
    stateHatched: '¡Ya nació!',
    mastery: (mastered: number) => `${mastered}/10 dominadas`,
    eggReady: (ready: number) => `${ready}/10 huevos`,
    cardAria: (table: number, name: string, state: string, mastery: string, recommended: boolean) =>
      `Tabla del ${table}, ${name}: ${state}. ${mastery}.${recommended ? ' Siguiente recomendado.' : ''} Toca para jugar.`,
    worldAria: 'Camino de la isla con diez paradas, una por tabla',
    flagLabel: '¡Siguiente!',
    stopLabel: (index: number) => `Parada ${index} de 10`,
    eggPedestal: (ready: number) => (ready === 0 ? 'Huevo por nacer' : `${ready} de 10 huevos`),
    dragonOnPath: (name: string) => `${name} te espera`,
  },
  dragons: dragonCopies,
  steps: {
    ver: 'Mira y cuenta',
    construir: 'Reparte los huevos',
    dominar: '¿Cuánto es?',
    verStep: 'Paso 1 de 3',
    construirStep: 'Paso 2 de 3',
    dominarStep: 'Paso 3 de 3',
  },
  ver: {
    title: 'Mira y cuenta',
    eggProgress: (index: number, total: number) => `Huevo ${index} de ${total}`,
    groupsLine: (b: number, a = 3) => groupsPhrase(a, b),
    groupsExclaim: (total: number) => `¡${cap(numberWord(total))}!`,
    groupsSpeak: (b: number, a = 3) => `${groupsPhrase(a, b)} ¡${numberWord(a * b)}!`,
    arrayLine: (b: number, a = 3) => filasPhrase(a, b),
    arrayEquation: (b: number, a = 3) => `${a} × ${b} = ${a * b}`,
    arraySpeak: (b: number, a = 3) => `${filasPhrase(a, b)}: ${numberWord(a * b)}`,
    groupAria: (index: number) => `Grupo ${index}`,
    cratesAria: (b: number, a = 3) =>
      a === 1 ? `Un grupo de ${b} huevos` : `${cap(numberWord(a))} grupos de ${b} huevos`,
    arrayAria: (b: number, a = 3) => `${filasPhrase(a, b)}: ${a * b} huevos en total`,
    nextAriaLabel: 'Siguiente huevo',
    again: 'Otra vez',
    againAria: 'Ver y escuchar la explicación otra vez',
    beatHook: '1 · ¡Mira!',
    beatCount: '2 · Contamos juntos',
    beatTurn: '3 · ¡Cuenta tú!',
    beatReveal: '¡Lo tienes!',
    beatArray: 'La cuadrícula',
    storyAria: (step: number, total: number) => `Explicación en ${total} pasos: paso ${step}`,
    yourTurnBadge: '¡Cuenta tú!',
    yourTurnHint: '¿Cuántos huevos hay? Dilo en voz alta',
    turnChip: 'Tu turno',
    hook0: (a: number, b: number) => `¡Mira, mira! ${cajasPhrase(a, b)}`,
    hook1: (a: number, b: number) => `¡Hola! Soy ${dragonCopies[a]?.name ?? 'tu dragón'}. ${cajasPhrase(a, b)}`,
    count1: (a: number, b: number) => `¡A contar! ${cap(groupsLower(a, b))}`,
    count2: (a: number, b: number) => `Contamos juntos: ${groupsLower(a, b)}`,
    total1: (total: number) => `¡${cap(numberWord(total))}! ¡Lo has clavado, equipo!`,
    yourTurn: [
      '¡Cuenta tú! ¿Cuántos huevos hay en total?',
      'Ahora te toca a ti: ¿cuánto es?',
      '¡Tu turno! Dilo en voz alta: ¿cuántos son?',
    ],
    replayHint: 'Puedes verlo otra vez cuando quieras',
  },
  racha: {
    badge: '¡Racha!',
    line: (streak: number) => `¡${streak} aciertos seguidos!`,
    aria: (streak: number) => `¡Racha de ${streak} aciertos seguidos!`,
    lines: [
      '¡Racha! ¡Tres seguidas! ¡Qué bien lo haces!',
      '¡Tres de tres! ¡Racha increíble!',
      '¡Racha! Tres aciertos seguidos. ¡Sigue así!',
    ],
  },
  praise: {
    correct: '¡Muy bien!',
    lines: [
      '¡Muy bien!',
      '¡Genial! ¡Lo tienes!',
      '¡Correcto! ¡Eres increíble!',
      '¡Sííí! ¡Muy bien!',
      '¡Perfecto! Sigue así.',
    ],
  },
  dragonVoice: {
    cheer: '¡Bien hecho, equipo!',
    bravo: '¡Bravo, bravo! ¡Me encanta!',
    oops: '¡Casi! Vamos a intentarlo otra vez.',
  },
  construir: {
    title: 'Reparte los huevos',
    eggProgress: (index: number, total: number) => `Reto ${index} de ${total}`,
    goal: (a: number, b: number) =>
      `${a} ${a === 1 ? 'caja' : 'cajas'} de ${b} ${b === 1 ? 'huevo' : 'huevos'}`,
    goalAria: (a: number, b: number) =>
      `Reparte ${a * b} huevos: ${a} ${a === 1 ? 'caja' : 'cajas'} de ${b} ${b === 1 ? 'huevo' : 'huevos'}`,
    howto:
      'Toca una caja para repartir los huevos. Si te pasas, toca un huevo para devolverlo al nido.',
    instructionSpeak: (b: number) =>
      b === 1 ? `Pon ${numberWord(1)} huevo en cada caja` : `Pon ${numberWord(b)} huevos en cada caja`,
    nestAria: (n: number) =>
      n === 1 ? 'Nido: queda 1 huevo por repartir' : `Nido: quedan ${n} huevos por repartir`,
    nestRemaining: (n: number) => (n === 1 ? '1 huevo por repartir' : `${n} huevos por repartir`),
    nestEmpty: 'Nido vacío',
    crateName: (index: number) => `Caja ${index}`,
    crateAria: (index: number, count: number, perCrate: number) =>
      `Caja ${index}: ${count} de ${perCrate} huevos. Toca para añadir ${
        count >= perCrate ? 'otro huevo' : 'un huevo'
      }`,
    crateReadyBadge: '¡Lista!',
    crateCount: (count: number, perCrate: number) => `${count}/${perCrate}`,
    eggAria: (crateIndex: number, eggNumber: number) =>
      `Devolver huevo ${eggNumber} de la caja ${crateIndex} al nido`,
    undo: 'Deshacer',
    undoAria: 'Deshacer: devolver el último huevo al nido',
    remaining: (n: number) => (n === 1 ? 'Falta 1 huevo' : `Faltan ${n} huevos`),
    over: (n: number) => (n === 1 ? 'Sobra 1 huevo' : `Sobran ${n} huevos`),
    evenHint: (perCrate: number) =>
      perCrate === 1 ? 'Cada caja necesita 1 huevo' : `Cada caja necesita ${perCrate} huevos`,
    allGood: '¡Listo!',
    hintShort: (index: number, n: number) =>
      n === 1 ? `En la caja ${index} falta 1 huevo.` : `En la caja ${index} faltan ${n} huevos.`,
    hintOver: (index: number, n: number) =>
      n === 1 ? `En la caja ${index} sobra 1 huevo.` : `En la caja ${index} sobran ${n} huevos.`,
    hintEven: (perCrate: number) =>
      perCrate === 1 ? 'Casi: todas las cajas necesitan 1 huevo.' : `Casi: todas las cajas necesitan ${perCrate} huevos.`,
    hintAnyShort: 'A alguna caja le faltan huevos.',
    hintAnyOver: 'A alguna caja le sobran huevos.',
    returnEgg: 'Toca un huevo para devolverlo al nido.',
    crateReadySay: '¡Caja lista!',
    success: (b: number, a = 3) => `¡Muy bien! ${a} × ${b} = ${a * b}`,
    successSpeak: (b: number, a = 3) =>
      `¡Muy bien! ${cap(numberWord(a))} por ${numberWord(b)} es ${numberWord(a * b)}`,
    shortBadge: (n: number) => (n === 1 ? 'falta 1' : `faltan ${n}`),
    overBadge: (n: number) => (n === 1 ? 'sobra 1' : `sobran ${n}`),
  },
  dominar: {
    title: '¿Cuánto es?',
    questionProgress: (index: number, total: number) => `Pregunta ${index} de ${total}`,
    equation: (b: number, a = 3) => `${a} × ${b} = ?`,
    questionAria: (b: number, a = 3) => `¿Cuánto es ${a} por ${b}?`,
    questionSpeak: (b: number, a = 3) => `¿Cuánto es ${numberWord(a)} por ${numberWord(b)}?`,
    listenAriaLabel: 'Oír la pregunta',
    optionAria: (value: number) => `Respuesta ${value}`,
    correct: '¡Muy bien!',
    retry: '¡Casi! Mira otra vez.',
    retrySoft: 'Casi, casi. Respira y prueba otra vez.',
    hint1: (b: number, a = 3) => (a === 1 ? `Mira: 1 grupo de ${b}` : `Mira: ${a} grupos de ${b}`),
    hint1Speak: (b: number, a = 3) =>
      `Mira: ${a === 1 ? 'un grupo' : `${numberWord(a)} grupos`} de ${numberWord(b)}`,
    hint2: 'Cuenta conmigo',
    hint2Speak: (total: number) => `Cuenta conmigo: ${countList(total)}`,
    hint3: (b: number, a = 3) => `${a} × ${b} = ${a * b}`,
    hint3Speak: (b: number, a = 3) =>
      `${cap(numberWord(a))} por ${numberWord(b)} es ${numberWord(a * b)}`,
    recount: 'Cuenta otra vez',
    recountAria: 'Volver a contar los huevos',
  },
  hatch: {
    title: '¡Nació un dragón!',
    badge: 'Nuevo en la guardería',
    waiting: 'El huevo se está abriendo…',
    heading: (name: string) => `¡Nació ${name}!`,
    body: (name: string, nickname: string) => `Es ${name}, ${nickname}. ¡Lo has cuidado genial!`,
    speak: (name: string, nickname: string) => `¡Nació ${name}! Es ${nickname}. ¡Lo has cuidado genial!`,
    toNursery: 'Ver mi guardería',
    playAgain: 'Jugar otra vez',
    chooseTable: 'Elegir otra tabla',
    skip: 'Saltar fiesta',
    skipAria: 'Saltar la fiesta de eclosión',
    cardTitle: (name: string) => `Tu carta de ${name}`,
    cardBadge: '¡Nueva carta!',
    cardHint: 'Ya está en tu colección de la guardería.',
    cardPowerLabel: 'Su poder',
    cardLine: () => '¡Nueva carta para tu colección!',
  },
  resumen: {
    title: '¡Genial!',
    body: 'Has cuidado muy bien los huevos. ¡Hasta mañana!',
    speak: '¡Genial! Has cuidado muy bien los huevos. ¡Hasta mañana!',
    ready: (n: number) => `${n} de 10 huevos listos`,
    mastered: (n: number) => `${n} de 10 ya dominadas`,
    tableDone: (table: number, name: string) => `Tabla del ${table} · ${name}`,
    highfiveTitle: '¡Choca esos cinco!',
    highfive: [
      '¡Choca esos cinco! Lo has hecho genial.',
      '¡Choca esos cinco! Tu dragón está muy orgulloso.',
    ],
    highfiveAria: (name: string) => `${name} te choca esos cinco`,
    playAgain: 'Jugar otra vez',
    replayTable: (table: number) => `Jugar otra vez × ${table}`,
    nextRecommended: (table: number, name: string) => `Seguir con × ${table}: ${name}`,
    nextRecommendedAria: (table: number) => `Empezar una sesión de la tabla del ${table}`,
    chooseTable: 'Elegir otra tabla',
    backHome: 'Volver al inicio',
    hintNotHatched: 'Vuelve otro día y tu dragón nacerá.',
    hintHatched: 'Tu dragón te espera en la guardería.',
  },
  nursery: {
    title: 'Mi guardería',
    collectionPill: 'Colección',
    dragonsCount: (dragons: number) => `${dragons} de 10 dragones`,
    collectionAria: (dragons: number) => `Colección de dragones: ${dragons} de 10`,
    slotTable: (table: number) => `× ${table}`,
    slotAriaHatched: (name: string, table: number, mastered: number) =>
      `${name}, tabla del ${table}: dragón nacido, ${mastered} de 10 dominadas. Toca para verlo.`,
    slotAriaEgg: (name: string, table: number, ready: number) =>
      `${name}, tabla del ${table}: ${
        ready === 0 ? 'huevo por nacer, 0 de 10 huevos listos' : `huevo con ${ready} de 10 huevos listos`
      }. Toca para verlo.`,
    stateHatched: '¡Ya nació!',
    stateEgg: (ready: number) => (ready === 0 ? 'Por nacer' : `${ready} de 10 huevos listos`),
    mastered: (mastered: number) => `${mastered} de 10`,
    masteredCaption: 'dominadas',
    masteryAria: (table: number, mastered: number) => `Maestría de la tabla del ${table}: ${mastered} de 10`,
    detailAria: (name: string) => `Ficha de ${name}`,
    detailTable: (table: number) => `Tabla del ${table}`,
    detailHatched: (mastered: number) => `¡Ya nació! ${mastered} de 10 dominadas`,
    detailEgg: (ready: number) => (ready === 0 ? 'Por nacer: 0 de 10 huevos listos' : `${ready} de 10 huevos listos`),
    detailEggHint: 'Cuando los 10 huevos estén listos, nacerá tu dragón.',
    powerLabel: 'Su poder',
    cardLabel: 'Carta de dragón',
    cardBadge: 'Carta conseguida',
    cardAria: (name: string) => `Carta de ${name}`,
    powerAria: (name: string, power: string) => `${name}: ${power}`,
    seeTable: 'Ver su tabla',
    hideTable: 'Ocultar tabla',
    tableAria: (table: number) => `Tabla del ${table} del 1 al 10`,
    playTable: 'Jugar su tabla',
    playTableAria: (name: string, table: number) => `Jugar una sesión de la tabla del ${table} con ${name}`,
    chooseTable: 'Elegir tabla',
    chooseTableAria: 'Elegir una tabla en el mapa',
    backHome: 'Volver al inicio',
    backHomeAria: 'Volver a la pantalla de inicio',
  },
  settings: {
    title: 'Ajustes',
    voice: 'Voz',
    voiceHint: 'Lee las preguntas y los números en voz alta',
    listenVoice: 'Escuchar voz',
    listenVoiceAria: 'Escuchar una muestra de la voz del juego',
    listenVoiceHint: 'Una muestra de la voz del juego',
    previewSpeak: '¡Hola! Vamos a jugar con los números. Tres cajitas de cuatro huevos… ¡Doce! ¡Lo has clavado!',
    sound: 'Sonidos',
    soundHint: 'Sonidos suaves del juego',
    motion: 'Movimiento reducido',
    motionHint: 'Menos animaciones y movimiento más tranquilo',
    motionOnConfirm: 'Movimiento reducido activado',
    motionOffConfirm: 'Movimiento reducido desactivado',
    switchOn: 'Sí',
    switchOff: 'No',
    voiceOnConfirm: 'Voz activada',
    soundOnConfirm: 'Sonidos activados',
    reset: 'Borrar progreso',
    resetConfirm: '¿Seguro? Se borrarán los huevos y los dragones de todas las tablas.',
    resetYes: 'Sí, borrar',
    resetNo: 'Cancelar',
    resetDone: 'Progreso borrado',
    close: 'Cerrar',
    closeAria: 'Cerrar ajustes',
  },
  webglFallback: 'Este dispositivo no puede mostrar la escena en 3D, pero puedes seguir jugando.',
  live: {
    eggAdded: (crate: number, count: number) => `Caja ${crate}: ${count} huevos`,
    eggRemoved: (crate: number, count: number) => `Caja ${crate}: ${count} huevos`,
    settingsOpen: 'Ajustes abiertos',
    settingsClosed: 'Ajustes cerrados',
    slotOpen: (name: string) => `Ficha de ${name} abierta`,
    slotClosed: 'Ficha cerrada',
    mapOpen: 'Mapa de tablas abierto',
    tableStart: (table: number) => `Empieza la tabla del ${table}`,
  },
} as const;
