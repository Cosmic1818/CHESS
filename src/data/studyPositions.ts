import type { StudyPosition } from '../types/chess';

export const STUDY_POSITIONS: StudyPosition[] = [
  {
    id: 'lucena-bridge',
    title: 'Lucena Bridge',
    category: 'Endgame',
    difficulty: 'Master',
    playerColor: 'w',
    // White K on d8, Pawn on d7, Rook on c1; Black K on b7, Rook on e2 (6 pieces -> Syzygy Tablebase active!)
    fen: '3K4/1k1P4/8/8/8/8/4r3/2R5 w - - 0 1',
    objective: 'White to move and win by building the 4th-rank bridge to shelter your King from Rook checks.',
    coachBrief:
      'Your King currently blocks the d7 pawn from queening. First keep the Black King cut off, lift your Rook to the 4th rank, then step out with your King and block checks with Rd4.',
    keyIdea: 'Building the Bridge (Rc4 -> Ke7 -> Rd4)',
  },
  {
    id: 'philidor-position',
    title: 'Philidor Position',
    category: 'Endgame',
    difficulty: 'Advanced',
    playerColor: 'b',
    // Black K on e8, Rook on a7; White K on e5, Pawn on e4, Rook on h1 (5 pieces -> Syzygy Tablebase active!)
    fen: '4k3/r7/8/4K3/4P3/8/8/7R b - - 0 1',
    objective: 'Black to move and hold the draw using Philidor’s 3rd-rank defense.',
    coachBrief:
      'Place your Rook on the 6th rank (Ra6!) to bar White’s King from advancing. The moment White pushes e5-e6, drop your Rook to the 1st rank (Ra1) to deliver unstoppable checks from behind.',
    keyIdea: '3rd-Rank Cut-Off -> Checks From Behind (Ra6!)',
  },
  {
    id: 'king-pawn-opposition',
    title: 'King & Pawn Opposition',
    category: 'Endgame',
    difficulty: 'Intermediate',
    playerColor: 'w',
    // White K on e5, Pawn on e4; Black K on e7 (3 pieces -> Syzygy Tablebase active!)
    fen: '8/4k3/8/4K3/4P3/8/8/8 w - - 0 1',
    objective: 'White to move and seize the critical key squares (d6, e6, f6) to promote the pawn.',
    coachBrief:
      'Resist pushing e5 immediately! Advance your King ahead of the pawn to d6 or f6, outflank the defending King via opposition, and escort the pawn to promotion.',
    keyIdea: 'Key Squares Ahead of the Pawn (Kd6 / Kf6)',
  },
  {
    id: 'greek-gift-sacrifice',
    title: 'Greek Gift Sacrifice',
    category: 'Tactics',
    difficulty: 'Intermediate',
    playerColor: 'w',
    // Classic French-structure Greek Gift where Black's f6 Knight is absent and Bxh7+ destroys the castle
    fen: 'r1bq1rk1/pppn1ppp/4p3/3pP3/3P4/2PB1N2/P1P2PPP/R1BQK2R w KQ - 1 9',
    objective: 'White to move and launch a decisive kingside mating attack.',
    coachBrief:
      'Black’s kingside lacks its key f6 defender and White’s Bishop, Knight, and Queen are primed. Sacrifice on h7 (Bxh7+!), follow up with Ng5+, and bring the Queen to h5.',
    keyIdea: 'Classic Bishop Sacrifice (1. Bxh7+ Kxh7 2. Ng5+)',
  },
  {
    id: 'fried-liver-defense',
    title: 'Fried Liver Defense',
    category: 'Opening Defense',
    difficulty: 'Intermediate',
    playerColor: 'b',
    // Exact position after 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5 d5 5.exd5 Nxd5 6.Nxf7 Kxf7 7.Qf3+
    fen: 'r1bq1b1r/ppp2kpp/2n5/3np3/2B5/5Q2/PPPP1PPP/RNB1K2R b KQ - 1 7',
    objective: 'Black to move: defend the pinned Knight on d5 and survive the Fried Liver attack.',
    coachBrief:
      'Retreating the King to e8 or g8 loses the d5 Knight immediately to Bxd5+. Step forward boldly with Ke6! to reinforce d5, then follow up with Nce7 and c6.',
    keyIdea: 'Active King Defense (7... Ke6!)',
  },
  {
    id: 'back-rank-tactics',
    title: 'Back-Rank Tactics',
    category: 'Tactics',
    difficulty: 'Intermediate',
    playerColor: 'w',
    // Classic deflection back-rank tactic: White Q on d4, R on d1 vs Black K on g8, R on d8, Q on e6
    fen: '3r2k1/5ppp/p3q3/1p6/3Q4/1P6/P4PPP/3R2K1 w - - 0 1',
    objective: 'White to move and exploit Black’s trapped King on the 8th rank.',
    coachBrief:
      'Black’s King has no luft on g8 and the d8 Rook is overloaded defending mate. Look for a forcing capture or deflection that breaks the back-rank guard.',
    keyIdea: 'Overloaded Back-Rank Defender (1. Qxd8+)',
  },
];
