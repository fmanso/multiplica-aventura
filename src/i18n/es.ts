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

export function numberWord(n: number): string {
  if (Number.isInteger(n) && n >= 0 && n < numberWords.length) return numberWords[n];
  return String(n);
}

function cap(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function countList(to: number): string {
  const upTo = Math.max(1, Math.min(Math.floor(to), numberWords.length - 1));
  return numberWords.slice(1, upTo + 1).join(', ');
}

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
    playAriaLabel: 'Jugar: empezar una sesión de la tabla del 3',
    playSub: 'Tabla del 3',
    nursery: 'Mi guardería',
    nurseryAriaLabel: 'Abrir mi guardería',
    readyBadge: (ready: number) => (ready > 0 ? `${ready} de 10 huevos listos` : 'Empieza con el dragón de los tríos'),
    hatchedBadge: 'Tu dragón ya está en la guardería',
  },
  steps: {
    ver: 'Mira y cuenta',
    construir: 'Coloca los huevos',
    dominar: '¿Cuánto es?',
    verStep: 'Paso 1 de 3',
    construirStep: 'Paso 2 de 3',
    dominarStep: 'Paso 3 de 3',
  },
  ver: {
    title: 'Mira y cuenta',
    eggProgress: (index: number, total: number) => `Huevo ${index} de ${total}`,
    groupsLine: (b: number) => `${cap(numberWord(3))} grupos de ${numberWord(b)}…`,
    groupsExclaim: (total: number) => `¡${cap(numberWord(total))}!`,
    groupsSpeak: (b: number) => `${cap(numberWord(3))} grupos de ${numberWord(b)}… ¡${numberWord(3 * b)}!`,
    arrayLine: (b: number) => (b === 1 ? '3 filas de 1 columna' : `3 filas de ${b} columnas`),
    arrayEquation: (b: number) => `3 × ${b} = ${3 * b}`,
    arraySpeak: (b: number) =>
      b === 1
        ? `Tres filas de una columna: ${numberWord(3)}`
        : `Tres filas de ${numberWord(b)} columnas: ${numberWord(3 * b)}`,
    groupAria: (index: number) => `Grupo ${index}`,
    cratesAria: (b: number) => `Tres grupos de ${b} huevos`,
    arrayAria: (b: number) => `Tres filas de ${b} huevos: ${3 * b} en total`,
    nextAriaLabel: 'Siguiente huevo',
  },
  construir: {
    title: 'Coloca los huevos',
    eggProgress: (index: number, total: number) => `Huevo ${index} de ${total}`,
    instruction: (b: number) => (b === 1 ? 'Pon 1 huevo en cada caja' : `Pon ${b} huevos en cada caja`),
    instructionSpeak: (b: number) =>
      b === 1 ? `Pon ${numberWord(1)} huevo en cada caja` : `Pon ${numberWord(b)} huevos en cada caja`,
    trayLabel: 'Huevos',
    trayAriaLabel: 'Coge un huevo y arrástralo hasta una caja',
    trayHint: 'Arrastra o toca una caja',
    crateName: (index: number) => `Caja ${index}`,
    crateAria: (index: number, count: number, perCrate: number) =>
      `Caja ${index}: ${count} de ${perCrate} huevos. Toca para añadir un huevo`,
    crateAriaFull: (index: number, count: number, perCrate: number) =>
      `Caja ${index}: ${count} de ${perCrate} huevos. Toca para añadir otro huevo`,
    eggAria: (crateIndex: number, eggNumber: number, perCrate: number) =>
      `Caja ${crateIndex}, huevo ${eggNumber} de ${perCrate}. Toca para quitarlo`,
    listo: 'Listo',
    listoAria: 'Listo: comprobar las cajas',
    remaining: (n: number) => (n === 1 ? 'Falta 1 huevo' : `Faltan ${n} huevos`),
    over: (n: number) => (n === 1 ? 'Sobra 1 huevo' : `Sobran ${n} huevos`),
    evenHint: (perCrate: number) =>
      perCrate === 1 ? 'Cada caja necesita 1 huevo' : `Cada caja necesita ${perCrate} huevos`,
    allGood: '¡Listo! Pulsa Listo.',
    hintShort: (index: number, n: number) =>
      n === 1 ? `En la caja ${index} falta 1 huevo.` : `En la caja ${index} faltan ${n} huevos.`,
    hintOver: (index: number, n: number) =>
      n === 1 ? `En la caja ${index} sobra 1 huevo.` : `En la caja ${index} sobran ${n} huevos.`,
    hintEven: (perCrate: number) =>
      perCrate === 1 ? 'Casi: todas las cajas necesitan 1 huevo.' : `Casi: todas las cajas necesitan ${perCrate} huevos.`,
    success: (b: number) => `¡Muy bien! 3 × ${b} = ${3 * b}`,
    successSpeak: (b: number) => `¡Muy bien! ${cap(numberWord(3))} por ${numberWord(b)} es ${numberWord(3 * b)}`,
    shortBadge: (n: number) => `−${n}`,
    overBadge: (n: number) => `+${n}`,
  },
  dominar: {
    title: '¿Cuánto es?',
    questionProgress: (index: number, total: number) => `Pregunta ${index} de ${total}`,
    equation: (b: number) => `3 × ${b} = ?`,
    questionAria: (b: number) => `¿Cuánto es 3 por ${b}?`,
    questionSpeak: (b: number) => `¿Cuánto es ${numberWord(3)} por ${numberWord(b)}?`,
    listenAriaLabel: 'Oír la pregunta',
    optionAria: (value: number) => `Respuesta ${value}`,
    correct: '¡Muy bien!',
    retry: '¡Casi! Mira otra vez.',
    hint1: (b: number) => `Mira: 3 grupos de ${b}`,
    hint1Speak: (b: number) => `Mira: tres grupos de ${numberWord(b)}`,
    hint2: 'Cuenta conmigo',
    hint2Speak: (total: number) => `Cuenta conmigo: ${countList(total)}`,
    hint3: (b: number) => `3 × ${b} = ${3 * b}`,
    hint3Speak: (b: number) => `${cap(numberWord(3))} por ${numberWord(b)} es ${numberWord(3 * b)}`,
    recount: 'Cuenta otra vez',
    recountAria: 'Volver a contar los huevos',
  },
  hatch: {
    title: '¡Nació un dragón!',
    dragonName: 'Dragón de los Tríos',
    body: 'Es el Dragón de los Tríos. ¡Lo has cuidado genial!',
    speak: '¡Nació un dragón! Es el Dragón de los Tríos.',
    toNursery: 'Volver a la guardería',
    playAgain: 'Jugar otra vez',
  },
  resumen: {
    title: '¡Genial!',
    body: 'Has cuidado muy bien los huevos. ¡Hasta mañana!',
    speak: '¡Genial! Has cuidado muy bien los huevos. ¡Hasta mañana!',
    ready: (n: number) => `${n} de 10 huevos listos`,
    mastered: (n: number) => `${n} de 10 ya dominadas`,
    playAgain: 'Jugar otra vez',
    hintNotHatched: 'Vuelve otro día y tu dragón nacerá.',
    hintHatched: 'Tu dragón te espera en la guardería.',
  },
  nursery: {
    title: 'Mi guardería',
    dragonName: 'Dragón de los Tríos',
    eggName: 'Huevo de los Tríos',
    hatched: '¡Ya nació!',
    notHatched: (ready: number) => `${ready} de 10 huevos listos`,
    notHatchedHint: 'Cuando los 10 huevos estén listos, nacerá tu dragón.',
    masteryTitle: 'Maestría de la tabla del 3',
    masteryValue: (mastered: number) => `${mastered} de 10`,
    masteryCaption: 'dominadas',
    masteryAria: (mastered: number) => `Maestría de la tabla del 3: ${mastered} de 10`,
    table3Title: 'Tabla del 3',
    table3Sub: 'Dragón de los Tríos',
    lockedTitle: (table: number) => `Tabla del ${table}`,
    locked: 'Próximamente',
    lockedAria: (table: number) => `Tabla del ${table}: próximamente`,
    playTable3: 'Jugar con el 3',
    playTable3Aria: 'Jugar una sesión de la tabla del 3',
    backHome: 'Volver al inicio',
    backHomeAria: 'Volver a la pantalla de inicio',
  },
  settings: {
    title: 'Ajustes',
    voice: 'Voz',
    voiceHint: 'Lee las preguntas y los números en voz alta',
    sound: 'Sonidos',
    soundHint: 'Sonidos suaves del juego',
    switchOn: 'Sí',
    switchOff: 'No',
    voiceOnConfirm: 'Voz activada',
    soundOnConfirm: 'Sonidos activados',
    reset: 'Borrar progreso',
    resetConfirm: '¿Seguro? Se borrarán los huevos y los dragones.',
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
  },
} as const;
