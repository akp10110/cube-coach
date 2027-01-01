import { applyMoves, parseMoves } from '../../core/moves'
import type { FaceletString, Move } from '../../core/types'
import { SOLVED } from '../../core/types'
import { UNIMPORTANT } from '../../render/colors'
import type { CubeMark } from './LessonCube'

const MIXED = applyMoves(SOLVED, parseMoves("F R U R' U' F' L2 B U2 R D' F2 L"))

export type PieceKind = 'middle' | 'edge' | 'corner'

export function pieceKind(index: number): PieceKind {
  return index === 4 ? 'middle' : index % 2 === 1 ? 'edge' : 'corner'
}

/** A solved cube with every other kind of piece grayed out. */
function only(kind: PieceKind): FaceletString {
  return [...SOLVED].map((c, i) => (pieceKind(i % 9) === kind ? c : UNIMPORTANT)).join('')
}

export interface Answer {
  text: string
  right?: boolean
  /** Said after choosing it: why it's right, or a nudge towards what is. */
  reply: string
}

export interface MeetLesson {
  title: string
  text: string
  state: FaceletString
  description: string
  marks?: readonly CubeMark[]
  question?: { text: string; answers: readonly Answer[] }
  tryTurns?: readonly { text: string; move: Move }[]
}

const A_MIDDLE = 'is a middle. It has only 1 color.'
const AN_EDGE = 'is an edge. It has 2 colors.'
const A_CORNER = 'is a corner. It has 3 colors.'

export const MEET_LESSONS: readonly MeetLesson[] = [
  {
    title: 'Middles never move',
    text: 'The middle sticker tells you what color that side will be.',
    state: MIXED,
    description:
      'A mixed cube with the middles ringed: white on top, green in front, red on the right',
    marks: (['U', 'F', 'R'] as const).map((face) => ({ face, index: 4 })),
    question: {
      text: 'What color will the side facing you be?',
      answers: [
        { text: 'Green', right: true, reply: 'Yes! Green middle, so it is the green side.' },
        { text: 'White', reply: 'White is the middle on top. Look at the side facing you.' },
        { text: 'Red', reply: 'Red is the middle on the right. Look at the side facing you.' },
      ],
    },
  },
  {
    title: 'Edges have 2 colors',
    text: 'They sit between two corners. Here, only the edges are colored in.',
    state: only('edge'),
    description: 'A cube with A on a middle, B between two corners, and C on a corner',
    marks: [
      { face: 'F', index: 4, label: 'A' },
      { face: 'F', index: 1, label: 'B' },
      { face: 'F', index: 8, label: 'C' },
    ],
    question: {
      text: 'Which one is an edge?',
      answers: [
        { text: 'A', reply: `A ${A_MIDDLE}` },
        { text: 'B', right: true, reply: `Yes! B ${AN_EDGE}` },
        { text: 'C', reply: `C ${A_CORNER}` },
      ],
    },
  },
  {
    title: 'Corners have 3 colors',
    text: 'A corner always stays a corner. An edge always stays an edge.',
    state: only('corner'),
    description: 'A cube with A on a corner, B between two corners, and C on a middle',
    marks: [
      { face: 'F', index: 2, label: 'A' },
      { face: 'F', index: 7, label: 'B' },
      { face: 'R', index: 4, label: 'C' },
    ],
    question: {
      text: 'Which one is a corner?',
      answers: [
        { text: 'A', right: true, reply: `Yes! A ${A_CORNER}` },
        { text: 'B', reply: `B ${AN_EDGE}` },
        { text: 'C', reply: `C ${A_MIDDLE}` },
      ],
    },
  },
  {
    title: 'How to hold it',
    text: 'Put the white middle on top. Then turn the cube until the green middle faces you.',
    state: MIXED,
    description:
      'A mixed cube with the white middle on top and the green middle in front, both ringed',
    marks: (['U', 'F'] as const).map((face) => ({ face, index: 4 })),
  },
  {
    title: 'Try three turns',
    text: 'Tap one to see it. Then copy it on your cube.',
    state: SOLVED,
    description: 'A cube that makes the turn you tap',
    tryTurns: [
      { text: 'Top row to the left', move: 'U' },
      { text: 'Right side up', move: 'R' },
      { text: 'Front like a clock', move: 'F' },
    ],
  },
]
