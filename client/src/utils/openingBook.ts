/**
 * Opening detection from ECO codes and move sequences.
 * Provides progressive identification: broad category early, specific by moves 5-7,
 * plus opening-book lines used to classify Book moves.
 */
import { OPENING_BOOK_LINES } from './openingBookData';

// Common ECO code to opening name mapping (abridged for common openings)
const ECO_OPENINGS: Record<string, { name: string; category: string }> = {
  // A00-A99: Flank openings
  A00: { name: 'Irregular Opening', category: 'Flank' },
  A01: { name: 'Nimzowitsch-Larsen Attack', category: 'Flank' },
  A02: { name: 'Bird\'s Opening', category: 'Flank' },
  A03: { name: 'Bird\'s Opening', category: 'Flank' },
  A04: { name: 'Reti Opening', category: 'Flank' },
  A05: { name: 'Reti Opening', category: 'Flank' },
  A06: { name: 'Reti Opening', category: 'Flank' },
  A07: { name: 'King\'s Indian Attack', category: 'Flank' },
  A08: { name: 'Reti Opening', category: 'Flank' },
  A09: { name: 'Reti Opening', category: 'Flank' },
  A10: { name: 'English Opening', category: 'Flank' },
  A11: { name: 'English Opening', category: 'Flank' },
  A12: { name: 'English Opening', category: 'Flank' },
  A13: { name: 'English Opening', category: 'Flank' },
  A14: { name: 'English Opening', category: 'Flank' },
  A15: { name: 'English Opening', category: 'Flank' },
  A16: { name: 'English Opening', category: 'Flank' },
  A17: { name: 'English Opening', category: 'Flank' },
  A18: { name: 'English Opening', category: 'Flank' },
  A19: { name: 'English Opening', category: 'Flank' },
  A20: { name: 'English Opening', category: 'Flank' },
  A21: { name: 'English Opening', category: 'Flank' },
  A22: { name: 'English Opening', category: 'Flank' },
  A23: { name: 'English Opening', category: 'Flank' },
  A24: { name: 'English Opening', category: 'Flank' },
  A25: { name: 'English Opening', category: 'Flank' },
  A26: { name: 'English Opening', category: 'Flank' },
  A27: { name: 'English Opening', category: 'Flank' },
  A28: { name: 'English Opening', category: 'Flank' },
  A29: { name: 'English Opening', category: 'Flank' },
  A30: { name: 'English Opening', category: 'Flank' },
  A31: { name: 'English Opening', category: 'Flank' },
  A32: { name: 'English Opening', category: 'Flank' },
  A33: { name: 'English Opening', category: 'Flank' },
  A34: { name: 'English Opening', category: 'Flank' },
  A35: { name: 'English Opening', category: 'Flank' },
  A36: { name: 'English Opening', category: 'Flank' },
  A37: { name: 'English Opening', category: 'Flank' },
  A38: { name: 'English Opening', category: 'Flank' },
  A39: { name: 'English Opening', category: 'Flank' },
  A40: { name: 'Queen\'s Pawn Game', category: 'Closed' },
  A41: { name: 'Queen\'s Pawn Game', category: 'Closed' },
  A42: { name: 'Modern Defense', category: 'Semi-Open' },
  A43: { name: 'Old Benoni Defense', category: 'Indian' },
  A44: { name: 'Old Benoni Defense', category: 'Indian' },
  A45: { name: 'Trompowsky Attack', category: 'Flank' },
  A46: { name: 'Queen\'s Pawn Game', category: 'Closed' },
  A47: { name: 'Queen\'s Indian Defense', category: 'Indian' },
  A48: { name: 'King\'s Indian Defense', category: 'Indian' },
  A49: { name: 'King\'s Indian Defense', category: 'Indian' },
  A50: { name: 'King\'s Indian Defense', category: 'Indian' },
  A51: { name: 'King\'s Indian Defense', category: 'Indian' },
  A52: { name: 'Budapest Gambit', category: 'Indian' },
  A53: { name: 'Old Indian Defense', category: 'Indian' },
  A54: { name: 'Old Indian Defense', category: 'Indian' },
  A55: { name: 'Old Indian Defense', category: 'Indian' },
  A56: { name: 'Benoni Defense', category: 'Indian' },
  A57: { name: 'Benoni Defense', category: 'Indian' },
  A58: { name: 'Benoni Defense', category: 'Indian' },
  A59: { name: 'Benoni Defense', category: 'Indian' },
  A60: { name: 'Benoni Defense', category: 'Indian' },
  A61: { name: 'Benoni Defense', category: 'Indian' },
  A62: { name: 'Benoni Defense', category: 'Indian' },
  A63: { name: 'Benoni Defense', category: 'Indian' },
  A64: { name: 'Benoni Defense', category: 'Indian' },
  A65: { name: 'Benoni Defense', category: 'Indian' },
  A66: { name: 'Benoni Defense', category: 'Indian' },
  A67: { name: 'Benoni Defense', category: 'Indian' },
  A68: { name: 'Benoni Defense', category: 'Indian' },
  A69: { name: 'Benoni Defense', category: 'Indian' },
  A70: { name: 'Benoni Defense', category: 'Indian' },
  A71: { name: 'Benoni Defense', category: 'Indian' },
  A72: { name: 'Benoni Defense', category: 'Indian' },
  A73: { name: 'Benoni Defense', category: 'Indian' },
  A74: { name: 'Benoni Defense', category: 'Indian' },
  A75: { name: 'Benoni Defense', category: 'Indian' },
  A76: { name: 'Benoni Defense', category: 'Indian' },
  A77: { name: 'Benoni Defense', category: 'Indian' },
  A78: { name: 'Benoni Defense', category: 'Indian' },
  A79: { name: 'Benoni Defense', category: 'Indian' },
  A80: { name: 'Dutch Defense', category: 'Flank' },
  A81: { name: 'Dutch Defense', category: 'Flank' },
  A82: { name: 'Dutch Defense', category: 'Flank' },
  A83: { name: 'Dutch Defense', category: 'Flank' },
  A84: { name: 'Dutch Defense', category: 'Flank' },
  A85: { name: 'Dutch Defense', category: 'Flank' },
  A86: { name: 'Dutch Defense', category: 'Flank' },
  A87: { name: 'Dutch Defense', category: 'Flank' },
  A88: { name: 'Dutch Defense', category: 'Flank' },
  A89: { name: 'Dutch Defense', category: 'Flank' },
  A90: { name: 'Dutch Defense', category: 'Flank' },
  A91: { name: 'Dutch Defense', category: 'Flank' },
  A92: { name: 'Dutch Defense', category: 'Flank' },
  A93: { name: 'Dutch Defense', category: 'Flank' },
  A94: { name: 'Dutch Defense', category: 'Flank' },
  A95: { name: 'Dutch Defense', category: 'Flank' },
  A96: { name: 'Dutch Defense', category: 'Flank' },
  A97: { name: 'Dutch Defense', category: 'Flank' },
  A98: { name: 'Dutch Defense', category: 'Flank' },
  A99: { name: 'Dutch Defense', category: 'Flank' },

  // B00-B99: Semi-open games (1.e4 without 1...e5)
  B00: { name: 'King\'s Pawn Opening', category: 'Open' },
  B01: { name: 'Scandinavian Defense', category: 'Semi-Open' },
  B02: { name: 'Alekhine\'s Defense', category: 'Semi-Open' },
  B03: { name: 'Alekhine\'s Defense', category: 'Semi-Open' },
  B04: { name: 'Alekhine\'s Defense', category: 'Semi-Open' },
  B05: { name: 'Alekhine\'s Defense', category: 'Semi-Open' },
  B06: { name: 'Robatsch Defense', category: 'Semi-Open' },
  B07: { name: 'Pirc Defense', category: 'Semi-Open' },
  B08: { name: 'Pirc Defense', category: 'Semi-Open' },
  B09: { name: 'Pirc Defense', category: 'Semi-Open' },
  B10: { name: 'Caro-Kann Defense', category: 'Semi-Open' },
  B11: { name: 'Caro-Kann Defense', category: 'Semi-Open' },
  B12: { name: 'Caro-Kann Defense', category: 'Semi-Open' },
  B13: { name: 'Caro-Kann Defense', category: 'Semi-Open' },
  B14: { name: 'Caro-Kann Defense', category: 'Semi-Open' },
  B15: { name: 'Caro-Kann Defense', category: 'Semi-Open' },
  B16: { name: 'Caro-Kann Defense', category: 'Semi-Open' },
  B17: { name: 'Caro-Kann Defense', category: 'Semi-Open' },
  B18: { name: 'Caro-Kann Defense', category: 'Semi-Open' },
  B19: { name: 'Caro-Kann Defense', category: 'Semi-Open' },
  B20: { name: 'Sicilian Defense', category: 'Open' },
  B21: { name: 'Sicilian Defense', category: 'Open' },
  B22: { name: 'Sicilian Defense', category: 'Open' },
  B23: { name: 'Sicilian Defense', category: 'Open' },
  B24: { name: 'Sicilian Defense', category: 'Open' },
  B25: { name: 'Sicilian Defense', category: 'Open' },
  B26: { name: 'Sicilian Defense', category: 'Open' },
  B27: { name: 'Sicilian Defense', category: 'Open' },
  B28: { name: 'Sicilian Defense', category: 'Open' },
  B29: { name: 'Sicilian Defense', category: 'Open' },
  B30: { name: 'Sicilian Defense', category: 'Open' },
  B31: { name: 'Sicilian Defense', category: 'Open' },
  B32: { name: 'Sicilian Defense', category: 'Open' },
  B33: { name: 'Sicilian Defense', category: 'Open' },
  B34: { name: 'Sicilian Defense', category: 'Open' },
  B35: { name: 'Sicilian Defense', category: 'Open' },
  B36: { name: 'Sicilian Defense', category: 'Open' },
  B37: { name: 'Sicilian Defense', category: 'Open' },
  B38: { name: 'Sicilian Defense', category: 'Open' },
  B39: { name: 'Sicilian Defense', category: 'Open' },
  B40: { name: 'Sicilian Defense', category: 'Open' },
  B41: { name: 'Sicilian Defense', category: 'Open' },
  B42: { name: 'Sicilian Defense', category: 'Open' },
  B43: { name: 'Sicilian Defense', category: 'Open' },
  B44: { name: 'Sicilian Defense', category: 'Open' },
  B45: { name: 'Sicilian Defense', category: 'Open' },
  B46: { name: 'Taimanov Variation', category: 'Open' },
  B47: { name: 'Taimanov Variation', category: 'Open' },
  B48: { name: 'Taimanov Variation', category: 'Open' },
  B49: { name: 'Taimanov Variation', category: 'Open' },
  B50: { name: 'Sicilian Defense', category: 'Open' },
  B51: { name: 'Sicilian Defense', category: 'Open' },
  B52: { name: 'Sicilian Defense', category: 'Open' },
  B53: { name: 'Sicilian Defense', category: 'Open' },
  B54: { name: 'Sicilian Defense', category: 'Open' },
  B55: { name: 'Sicilian Defense', category: 'Open' },
  B56: { name: 'Sicilian Defense', category: 'Open' },
  B57: { name: 'Sicilian Defense', category: 'Open' },
  B58: { name: 'Sicilian Defense', category: 'Open' },
  B59: { name: 'Sicilian Defense', category: 'Open' },
  B60: { name: 'Sicilian Defense', category: 'Open' },
  B61: { name: 'Sicilian Defense', category: 'Open' },
  B62: { name: 'Sicilian Defense', category: 'Open' },
  B63: { name: 'Sicilian Defense', category: 'Open' },
  B64: { name: 'Sicilian Defense', category: 'Open' },
  B65: { name: 'Sicilian Defense', category: 'Open' },
  B66: { name: 'Sicilian Defense', category: 'Open' },
  B67: { name: 'Sicilian Defense', category: 'Open' },
  B68: { name: 'Sicilian Defense', category: 'Open' },
  B69: { name: 'Sicilian Defense', category: 'Open' },
  B70: { name: 'Sicilian Defense', category: 'Open' },
  B71: { name: 'Sicilian Defense', category: 'Open' },
  B72: { name: 'Sicilian Defense', category: 'Open' },
  B73: { name: 'Sicilian Defense', category: 'Open' },
  B74: { name: 'Sicilian Defense', category: 'Open' },
  B75: { name: 'Sicilian Defense', category: 'Open' },
  B76: { name: 'Sicilian Defense', category: 'Open' },
  B77: { name: 'Sicilian Defense', category: 'Open' },
  B78: { name: 'Sicilian Defense', category: 'Open' },
  B79: { name: 'Sicilian Defense', category: 'Open' },
  B80: { name: 'Sicilian Defense', category: 'Open' },
  B81: { name: 'Sicilian Defense', category: 'Open' },
  B82: { name: 'Sicilian Defense', category: 'Open' },
  B83: { name: 'Sicilian Defense', category: 'Open' },
  B84: { name: 'Sicilian Defense', category: 'Open' },
  B85: { name: 'Sicilian Defense', category: 'Open' },
  B86: { name: 'Sicilian Defense', category: 'Open' },
  B87: { name: 'Sicilian Defense', category: 'Open' },
  B88: { name: 'Sicilian Defense', category: 'Open' },
  B89: { name: 'Sicilian Defense', category: 'Open' },
  B90: { name: 'Sicilian Defense', category: 'Open' },
  B91: { name: 'Sicilian Defense', category: 'Open' },
  B92: { name: 'Sicilian Defense', category: 'Open' },
  B93: { name: 'Sicilian Defense', category: 'Open' },
  B94: { name: 'Sicilian Defense', category: 'Open' },
  B95: { name: 'Sicilian Defense', category: 'Open' },
  B96: { name: 'Sicilian Defense', category: 'Open' },
  B97: { name: 'Sicilian Defense', category: 'Open' },
  B98: { name: 'Sicilian Defense', category: 'Open' },
  B99: { name: 'Sicilian Defense', category: 'Open' },

  // C00-C99: Open games (1.e4 e5)
  C00: { name: 'French Defense', category: 'Semi-Open' },
  C01: { name: 'French Defense', category: 'Semi-Open' },
  C02: { name: 'French Defense', category: 'Semi-Open' },
  C03: { name: 'French Defense', category: 'Semi-Open' },
  C04: { name: 'French Defense', category: 'Semi-Open' },
  C05: { name: 'French Defense', category: 'Semi-Open' },
  C06: { name: 'French Defense', category: 'Semi-Open' },
  C07: { name: 'French Defense', category: 'Semi-Open' },
  C08: { name: 'French Defense', category: 'Semi-Open' },
  C09: { name: 'French Defense', category: 'Semi-Open' },
  C10: { name: 'French Defense', category: 'Semi-Open' },
  C11: { name: 'French Defense', category: 'Semi-Open' },
  C12: { name: 'French Defense', category: 'Semi-Open' },
  C13: { name: 'French Defense', category: 'Semi-Open' },
  C14: { name: 'French Defense', category: 'Semi-Open' },
  C15: { name: 'French Defense', category: 'Semi-Open' },
  C16: { name: 'French Defense', category: 'Semi-Open' },
  C17: { name: 'French Defense', category: 'Semi-Open' },
  C18: { name: 'French Defense', category: 'Semi-Open' },
  C19: { name: 'French Defense', category: 'Semi-Open' },
  C20: { name: 'King\'s Pawn Game', category: 'Open' },
  C21: { name: 'Center Game', category: 'Open' },
  C22: { name: 'Center Game', category: 'Open' },
  C23: { name: 'Bishop\'s Opening', category: 'Open' },
  C24: { name: 'Bishop\'s Opening', category: 'Open' },
  C25: { name: 'Vienna Game', category: 'Open' },
  C26: { name: 'Vienna Game', category: 'Open' },
  C27: { name: 'Vienna Game', category: 'Open' },
  C28: { name: 'Vienna Game', category: 'Open' },
  C29: { name: 'Vienna Game', category: 'Open' },
  C30: { name: 'King\'s Gambit', category: 'Open' },
  C31: { name: 'King\'s Gambit', category: 'Open' },
  C32: { name: 'King\'s Gambit', category: 'Open' },
  C33: { name: 'King\'s Gambit', category: 'Open' },
  C34: { name: 'King\'s Gambit', category: 'Open' },
  C35: { name: 'King\'s Gambit', category: 'Open' },
  C36: { name: 'King\'s Gambit', category: 'Open' },
  C37: { name: 'King\'s Gambit', category: 'Open' },
  C38: { name: 'King\'s Gambit', category: 'Open' },
  C39: { name: 'King\'s Gambit', category: 'Open' },
  C40: { name: 'King\'s Knight Opening', category: 'Open' },
  C41: { name: 'Philidor Defense', category: 'Open' },
  C42: { name: 'Petrov Defense', category: 'Open' },
  C43: { name: 'Petrov Defense', category: 'Open' },
  C44: { name: 'Petrov Defense', category: 'Open' },
  C45: { name: 'Scotch Game', category: 'Open' },
  C46: { name: 'Scotch Game', category: 'Open' },
  C47: { name: 'Scotch Game', category: 'Open' },
  C48: { name: 'Four Knights Game', category: 'Open' },
  C49: { name: 'Four Knights Game', category: 'Open' },
  C50: { name: 'Italian Game', category: 'Open' },
  C51: { name: 'Italian Game', category: 'Open' },
  C52: { name: 'Italian Game', category: 'Open' },
  C53: { name: 'Giuoco Piano', category: 'Open' },
  C54: { name: 'Giuoco Piano', category: 'Open' },
  C55: { name: 'Two Knights Defense', category: 'Open' },
  C56: { name: 'Two Knights Defense', category: 'Open' },
  C57: { name: 'Two Knights Defense', category: 'Open' },
  C58: { name: 'Two Knights Defense', category: 'Open' },
  C59: { name: 'Two Knights Defense', category: 'Open' },
  C60: { name: 'Ruy Lopez', category: 'Open' },
  C61: { name: 'Ruy Lopez', category: 'Open' },
  C62: { name: 'Ruy Lopez', category: 'Open' },
  C63: { name: 'Ruy Lopez', category: 'Open' },
  C64: { name: 'Ruy Lopez', category: 'Open' },
  C65: { name: 'Ruy Lopez', category: 'Open' },
  C66: { name: 'Ruy Lopez', category: 'Open' },
  C67: { name: 'Ruy Lopez', category: 'Open' },
  C68: { name: 'Ruy Lopez', category: 'Open' },
  C69: { name: 'Ruy Lopez', category: 'Open' },
  C70: { name: 'Ruy Lopez', category: 'Open' },
  C71: { name: 'Ruy Lopez', category: 'Open' },
  C72: { name: 'Ruy Lopez', category: 'Open' },
  C73: { name: 'Ruy Lopez', category: 'Open' },
  C74: { name: 'Ruy Lopez', category: 'Open' },
  C75: { name: 'Ruy Lopez', category: 'Open' },
  C76: { name: 'Ruy Lopez', category: 'Open' },
  C77: { name: 'Ruy Lopez', category: 'Open' },
  C78: { name: 'Ruy Lopez', category: 'Open' },
  C79: { name: 'Ruy Lopez', category: 'Open' },
  C80: { name: 'Ruy Lopez', category: 'Open' },
  C81: { name: 'Ruy Lopez', category: 'Open' },
  C82: { name: 'Ruy Lopez', category: 'Open' },
  C83: { name: 'Ruy Lopez', category: 'Open' },
  C84: { name: 'Ruy Lopez', category: 'Open' },
  C85: { name: 'Ruy Lopez', category: 'Open' },
  C86: { name: 'Ruy Lopez', category: 'Open' },
  C87: { name: 'Ruy Lopez', category: 'Open' },
  C88: { name: 'Ruy Lopez', category: 'Open' },
  C89: { name: 'Ruy Lopez', category: 'Open' },
  C90: { name: 'Ruy Lopez', category: 'Open' },
  C91: { name: 'Ruy Lopez', category: 'Open' },
  C92: { name: 'Ruy Lopez', category: 'Open' },
  C93: { name: 'Ruy Lopez', category: 'Open' },
  C94: { name: 'Ruy Lopez', category: 'Open' },
  C95: { name: 'Ruy Lopez', category: 'Open' },
  C96: { name: 'Ruy Lopez', category: 'Open' },
  C97: { name: 'Ruy Lopez', category: 'Open' },
  C98: { name: 'Ruy Lopez', category: 'Open' },
  C99: { name: 'Ruy Lopez', category: 'Open' },

  // D00-D99: Closed games (1.d4 d5)
  D00: { name: 'Queen\'s Pawn Game', category: 'Closed' },
  D01: { name: 'Richter-Veresov Attack', category: 'Closed' },
  D02: { name: 'Queen\'s Pawn Game', category: 'Closed' },
  D03: { name: 'Torre Attack', category: 'Closed' },
  D04: { name: 'Queen\'s Pawn Game', category: 'Closed' },
  D05: { name: 'Queen\'s Pawn Game', category: 'Closed' },
  D06: { name: 'Queen\'s Gambit', category: 'Closed' },
  D07: { name: 'Queen\'s Gambit', category: 'Closed' },
  D08: { name: 'Queen\'s Gambit', category: 'Closed' },
  D09: { name: 'Queen\'s Gambit', category: 'Closed' },
  D10: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D11: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D12: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D13: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D14: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D15: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D16: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D17: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D18: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D19: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D20: { name: 'Queen\'s Gambit Accepted', category: 'Closed' },
  D21: { name: 'Queen\'s Gambit Accepted', category: 'Closed' },
  D22: { name: 'Queen\'s Gambit Accepted', category: 'Closed' },
  D23: { name: 'Queen\'s Gambit Accepted', category: 'Closed' },
  D24: { name: 'Queen\'s Gambit Accepted', category: 'Closed' },
  D25: { name: 'Queen\'s Gambit Accepted', category: 'Closed' },
  D26: { name: 'Queen\'s Gambit Accepted', category: 'Closed' },
  D27: { name: 'Queen\'s Gambit Accepted', category: 'Closed' },
  D28: { name: 'Queen\'s Gambit Accepted', category: 'Closed' },
  D29: { name: 'Queen\'s Gambit Accepted', category: 'Closed' },
  D30: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D31: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D32: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D33: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D34: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D35: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D36: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D37: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D38: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D39: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D40: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D41: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D42: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D43: { name: 'Semi-Slav Defense', category: 'Closed' },
  D44: { name: 'Semi-Slav Defense', category: 'Closed' },
  D45: { name: 'Semi-Slav Defense', category: 'Closed' },
  D46: { name: 'Semi-Slav Defense', category: 'Closed' },
  D47: { name: 'Semi-Slav Defense', category: 'Closed' },
  D48: { name: 'Semi-Slav Defense', category: 'Closed' },
  D49: { name: 'Semi-Slav Defense', category: 'Closed' },
  D50: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D51: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D52: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D53: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D54: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D55: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D56: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D57: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D58: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D59: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D60: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D61: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D62: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D63: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D64: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D65: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D66: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D67: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D68: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D69: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D70: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D71: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D72: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D73: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D74: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D75: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D76: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D77: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D78: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D79: { name: 'Queen\'s Gambit Declined', category: 'Closed' },
  D80: { name: 'Grunfeld Defense', category: 'Indian' },
  D81: { name: 'Grunfeld Defense', category: 'Indian' },
  D82: { name: 'Grunfeld Defense', category: 'Indian' },
  D83: { name: 'Grunfeld Defense', category: 'Indian' },
  D84: { name: 'Grunfeld Defense', category: 'Indian' },
  D85: { name: 'Grunfeld Defense', category: 'Indian' },
  D86: { name: 'Grunfeld Defense', category: 'Indian' },
  D87: { name: 'Grunfeld Defense', category: 'Indian' },
  D88: { name: 'Grunfeld Defense', category: 'Indian' },
  D89: { name: 'Grunfeld Defense', category: 'Indian' },
  D90: { name: 'Grunfeld Defense', category: 'Indian' },
  D91: { name: 'Grunfeld Defense', category: 'Indian' },
  D92: { name: 'Grunfeld Defense', category: 'Indian' },
  D93: { name: 'Grunfeld Defense', category: 'Indian' },
  D94: { name: 'Grunfeld Defense', category: 'Indian' },
  D95: { name: 'Grunfeld Defense', category: 'Indian' },
  D96: { name: 'Grunfeld Defense', category: 'Indian' },
  D97: { name: 'Grunfeld Defense', category: 'Indian' },
  D98: { name: 'Grunfeld Defense', category: 'Indian' },
  D99: { name: 'Grunfeld Defense', category: 'Indian' },

  // E00-E99: Indian systems (1.d4 Nf6)
  E00: { name: 'Queen\'s Pawn Game', category: 'Closed' },
  E01: { name: 'Catalan Opening', category: 'Closed' },
  E02: { name: 'Catalan Opening', category: 'Closed' },
  E03: { name: 'Catalan Opening', category: 'Closed' },
  E04: { name: 'Catalan Opening', category: 'Closed' },
  E05: { name: 'Catalan Opening', category: 'Closed' },
  E06: { name: 'Catalan Opening', category: 'Closed' },
  E07: { name: 'Catalan Opening', category: 'Closed' },
  E08: { name: 'Catalan Opening', category: 'Closed' },
  E09: { name: 'Catalan Opening', category: 'Closed' },
  E10: { name: 'Queen\'s Indian Defense', category: 'Indian' },
  E11: { name: 'Queen\'s Indian Defense', category: 'Indian' },
  E12: { name: 'Queen\'s Indian Defense', category: 'Indian' },
  E13: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E14: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E15: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E16: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E17: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E18: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E19: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E20: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E21: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E22: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E23: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E24: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E25: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E26: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E27: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E28: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E29: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E30: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E31: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E32: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E33: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E34: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E35: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E36: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E37: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E38: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E39: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E40: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E41: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E42: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E43: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E44: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E45: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E46: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E47: { name: 'Nimzo-Indian Defense', category: 'Indian' },
  E48: { name: 'King\'s Indian Defense', category: 'Indian' },
  E49: { name: 'King\'s Indian Defense', category: 'Indian' },
  E50: { name: 'King\'s Indian Defense', category: 'Indian' },
  E51: { name: 'King\'s Indian Defense', category: 'Indian' },
  E52: { name: 'King\'s Indian Defense', category: 'Indian' },
  E53: { name: 'King\'s Indian Defense', category: 'Indian' },
  E54: { name: 'King\'s Indian Defense', category: 'Indian' },
  E55: { name: 'King\'s Indian Defense', category: 'Indian' },
  E56: { name: 'King\'s Indian Defense', category: 'Indian' },
  E57: { name: 'King\'s Indian Defense', category: 'Indian' },
  E58: { name: 'King\'s Indian Defense', category: 'Indian' },
  E59: { name: 'King\'s Indian Defense', category: 'Indian' },
  E60: { name: 'King\'s Indian Defense', category: 'Indian' },
  E61: { name: 'King\'s Indian Defense', category: 'Indian' },
  E62: { name: 'King\'s Indian Defense', category: 'Indian' },
  E63: { name: 'King\'s Indian Defense', category: 'Indian' },
  E64: { name: 'King\'s Indian Defense', category: 'Indian' },
  E65: { name: 'King\'s Indian Defense', category: 'Indian' },
  E66: { name: 'King\'s Indian Defense', category: 'Indian' },
  E67: { name: 'King\'s Indian Defense', category: 'Indian' },
  E68: { name: 'King\'s Indian Defense', category: 'Indian' },
  E69: { name: 'King\'s Indian Defense', category: 'Indian' },
  E70: { name: 'King\'s Indian Defense', category: 'Indian' },
  E71: { name: 'King\'s Indian Defense', category: 'Indian' },
  E72: { name: 'King\'s Indian Defense', category: 'Indian' },
  E73: { name: 'King\'s Indian Defense', category: 'Indian' },
  E74: { name: 'King\'s Indian Defense', category: 'Indian' },
  E75: { name: 'King\'s Indian Defense', category: 'Indian' },
  E76: { name: 'King\'s Indian Defense', category: 'Indian' },
  E77: { name: 'King\'s Indian Defense', category: 'Indian' },
  E78: { name: 'King\'s Indian Defense', category: 'Indian' },
  E79: { name: 'King\'s Indian Defense', category: 'Indian' },
  E80: { name: 'King\'s Indian Defense', category: 'Indian' },
  E81: { name: 'King\'s Indian Defense', category: 'Indian' },
  E82: { name: 'King\'s Indian Defense', category: 'Indian' },
  E83: { name: 'King\'s Indian Defense', category: 'Indian' },
  E84: { name: 'King\'s Indian Defense', category: 'Indian' },
  E85: { name: 'King\'s Indian Defense', category: 'Indian' },
  E86: { name: 'King\'s Indian Defense', category: 'Indian' },
  E87: { name: 'King\'s Indian Defense', category: 'Indian' },
  E88: { name: 'King\'s Indian Defense', category: 'Indian' },
  E89: { name: 'King\'s Indian Defense', category: 'Indian' },
  E90: { name: 'King\'s Indian Defense', category: 'Indian' },
  E91: { name: 'King\'s Indian Defense', category: 'Indian' },
  E92: { name: 'King\'s Indian Defense', category: 'Indian' },
  E93: { name: 'King\'s Indian Defense', category: 'Indian' },
  E94: { name: 'King\'s Indian Defense', category: 'Indian' },
  E95: { name: 'King\'s Indian Defense', category: 'Indian' },
  E96: { name: 'King\'s Indian Defense', category: 'Indian' },
  E97: { name: 'King\'s Indian Defense', category: 'Indian' },
  E98: { name: 'King\'s Indian Defense', category: 'Indian' },
  E99: { name: 'King\'s Indian Defense', category: 'Indian' },
};

interface OpeningInfo {
  /** Main label to show for the current confidence level. */
  name: string;
  /** Broad opening family, e.g. "Sicilian Defense". */
  family: string;
  category: string;
  eco?: string;
  movesPlayed: number;
  confidence: 'early' | 'developing' | 'identified';
}

const BROAD_LABELS: Record<string, string> = {
  Open: 'Open Game',
  'Semi-Open': 'Semi-Open Game',
  Closed: 'Closed Game',
  Indian: 'Indian Game',
  Flank: 'Flank Opening',
  Irregular: 'Irregular Opening',
  Unknown: 'Unknown Opening',
};

/** Unique opening family names from the ECO table, longest first for prefix matching. */
const FAMILY_ENTRIES: { name: string; category: string }[] = (() => {
  const seen = new Map<string, string>();
  for (const entry of Object.values(ECO_OPENINGS)) {
    if (!seen.has(entry.name)) seen.set(entry.name, entry.category);
  }
  return Array.from(seen.entries())
    .map(([name, category]) => ({ name, category }))
    .sort((a, b) => b.name.length - a.name.length);
})();

const GENERIC_FAMILY = /^(king's pawn opening|king's pawn game|king's knight opening|queen's pawn game|queen's pawn opening|irregular opening|unknown opening)$/i;

/**
 * Turn a chess.com opening slug or URL into human-readable words.
 * Examples:
 *   "Caro-Kann-Defense-Breyer-Variation...7.O-O-Bg4-8.h3-Bh5" -> "Caro-Kann Defense Breyer Variation"
 *   "https://www.chess.com/openings/Nimzowitsch-Defense-2.d4-e6-3.Nf3" -> "Nimzowitsch Defense"
 */
function slugToWords(raw: string): string {
  let s = raw;
  try {
    s = decodeURIComponent(s);
  } catch {
    /* keep raw */
  }
  s = s.replace(/^.*\/openings\//i, '').replace(/[?#].*$/, '');
  // Drop the move list suffix ("...7.O-O-Bg4" or "-2.d4-e6-3.Nf3").
  const cut = s.search(/(?:\.\.\.|-\d+\.|\d+\.)/);
  if (cut > 0) s = s.slice(0, cut);
  s = s.replace(/\.\.\./g, ' ').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  s = s
    .replace(/\bCaro Kann\b/gi, 'Caro-Kann')
    .replace(/\bNimzo Indian\b/gi, 'Nimzo-Indian')
    .replace(/\bSemi Slav\b/gi, 'Semi-Slav')
    .replace(/\bSemi Tarrasch\b/gi, 'Semi-Tarrasch')
    .replace(/\bQueens\b/gi, "Queen's")
    .replace(/\bKings\b/gi, "King's")
    .replace(/\bAlekhines\b/gi, "Alekhine's")
    .replace(/\bBirds\b/gi, "Bird's")
    .replace(/\bBishops\b/gi, "Bishop's")
    .replace(/\bRetis\b/gi, "Reti's")
    .replace(/\bSt George\b/gi, 'St. George');
  return s;
}

function guessCategory(family: string): string {
  const f = family.toLowerCase();
  if (/sicilian|french|caro|pirc|alekhine|scandinavian|modern|robatsch|owen|nimzowitsch/.test(f)) return 'Semi-Open';
  if (/ruy|italian|giuoco|two knights|four knights|scotch|petrov|philidor|vienna|king's gambit|king's pawn|bishop's|center game|danish|ponziani|latvian|elephant|russian|hungarian/.test(f)) return 'Open';
  if (/indian|benoni|benko|budapest|dutch|grunfeld|bogo|trompowsky|old indian/.test(f)) return 'Indian';
  if (/english|reti|bird|nimzowitsch-larsen|larsen|king's indian attack|polish|grob/.test(f)) return 'Flank';
  if (/queen's|slav|catalan|london|colle|torre|blackmar/.test(f)) return 'Closed';
  return 'Unknown';
}

interface DerivedOpening {
  family: string;
  variation: string;
  category: string;
}

function deriveFromSlug(rawUrl: string): DerivedOpening | null {
  const words = slugToWords(rawUrl);
  if (!words) return null;
  const lower = words.toLowerCase();

  for (const entry of FAMILY_ENTRIES) {
    const nameLower = entry.name.toLowerCase();
    if (lower === nameLower || lower.startsWith(`${nameLower} `)) {
      return {
        family: entry.name,
        variation: words.split(' ').slice(entry.name.split(' ').length).join(' ').trim(),
        category: entry.category,
      };
    }
  }

  // Generic fallback: "X Defense ...", "X Opening ...", etc.
  const parts = words.split(' ');
  let familyWords = 1;
  const second = (parts[1] || '').toLowerCase();
  if (['defense', 'opening', 'game', 'gambit', 'attack', 'system', 'development', 'counterattack', 'variation', 'indian'].includes(second)) {
    familyWords = 2;
  }
  const family = parts.slice(0, familyWords).join(' ');
  const variation = parts.slice(familyWords).join(' ').trim();
  return { family, variation, category: guessCategory(family) };
}

const VALID_ECO = /^[A-E]\d{2}$/i;

/**
 * Resolve an opening name with progressive confidence.
 *
 * `ecoCode` may be a plain ECO code ("B19"), a chess.com opening URL, or anything
 * else found in API data (non-ECO values are ignored). `ecoUrl` is an optional
 * chess.com opening URL (e.g. from the PGN "ECOUrl" header) used to derive the
 * family and variation.
 *
 * Confidence is based on full moves played (movesPlayed is plies):
 *   - moves 1-2   -> "early": broad opening style (Open Game, Semi-Open Game, ...)
 *   - moves 3-5   -> "developing": likely opening family (Sicilian Defense)
 *   - move 6+     -> "identified": family + variation (Sicilian Defense: Najdorf Variation)
 */
export function getOpeningInfo(ecoCode: string | undefined, movesPlayed: number, ecoUrl?: string): OpeningInfo {
  const raw = (ecoCode ?? '').trim();
  const rawUrl = (ecoUrl ?? '').trim();

  let eco: string | undefined;
  let tableEntry: { name: string; category: string } | undefined;

  if (VALID_ECO.test(raw)) {
    eco = raw.slice(0, 3).toUpperCase();
    tableEntry = ECO_OPENINGS[eco];
  }

  let urlCandidate = '';
  if (/openings\//i.test(rawUrl)) urlCandidate = rawUrl;
  else if (!VALID_ECO.test(raw) && /openings\//i.test(raw)) urlCandidate = raw;

  const derived = urlCandidate ? deriveFromSlug(urlCandidate) : null;

  let family = '';
  let category = 'Unknown';
  let variation = '';

  if (derived) {
    family = derived.family;
    variation = derived.variation;
    category = derived.category;
  }

  if (tableEntry) {
    if (!derived) {
      family = tableEntry.name;
      category = tableEntry.category;
    } else if (!GENERIC_FAMILY.test(tableEntry.name)) {
      // Trust the established ECO family when the table has a specific name.
      family = tableEntry.name;
      category = tableEntry.category;
      const words = slugToWords(urlCandidate);
      if (words.toLowerCase().startsWith(`${family.toLowerCase()} `)) {
        variation = words.split(' ').slice(family.split(' ').length).join(' ').trim();
      }
    }
  }

  if (!family) {
    family = 'Unknown Opening';
    category = 'Unknown';
    variation = '';
  }

  const fullMoves = Math.ceil(Math.max(0, movesPlayed) / 2);
  let confidence: OpeningInfo['confidence'] = 'identified';
  if (fullMoves <= 2) confidence = 'early';
  else if (fullMoves <= 5) confidence = 'developing';

  let name: string;
  if (confidence === 'early') {
    name = BROAD_LABELS[category] || 'Unknown Opening';
  } else if (confidence === 'developing') {
    name = family;
  } else {
    name = variation ? `${family}: ${variation}` : family;
  }

  return { name, family, category, eco, movesPlayed, confidence };
}

/** Human-readable label for the confidence level. */
export function getConfidenceLabel(confidence: OpeningInfo['confidence']): string {
  switch (confidence) {
    case 'early': return 'Opening family';
    case 'developing': return 'Likely opening';
    case 'identified': return 'Opening';
  }
}

/** Color used for the confidence accent. */
export function getConfidenceColor(confidence: OpeningInfo['confidence']): string {
  switch (confidence) {
    case 'early': return '#9aa3ad';
    case 'developing': return '#f0c15c';
    case 'identified': return '#81b64c';
  }
}

/* ============================================================
   Opening book — common moves for each opening family
   ============================================================ */

const BOOK_LOOKUP = new Map<string, string[]>();
for (const [family, lines] of Object.entries(OPENING_BOOK_LINES)) {
  BOOK_LOOKUP.set(family.toLowerCase(), lines);
}

function normalizeSan(san: string): string {
  return san
    .replace(/[!?]+/g, '')
    .replace(/0-0-0/g, 'O-O-O')
    .replace(/0-0/g, 'O-O')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Common book lines (SAN) for an opening family, if available. */
export function getOpeningBookLines(family: string | undefined): string[] {
  if (!family) return [];
  return BOOK_LOOKUP.get(family.trim().toLowerCase()) ?? [];
}

export interface BookMoveCheck {
  eco?: string;
  ecoUrl?: string;
  /** SAN moves of the game up to and including the move being checked. */
  historySans: string[];
  /** Number of plies played including this move (1-based). */
  ply: number;
}

/**
 * A move is a Book move when the game so far (including this move) matches a
 * prefix of any common line in the detected opening family's book.
 */
export function isBookMove({ eco, ecoUrl, historySans, ply }: BookMoveCheck): boolean {
  if (ply <= 0 || historySans.length < ply) return false;
  const opening = getOpeningInfo(eco, ply, ecoUrl);
  const lines = getOpeningBookLines(opening.family);
  if (lines.length === 0) return false;
  const played = historySans.slice(0, ply).map(normalizeSan);
  return lines.some((line) => {
    const tokens = line.split(/\s+/).filter(Boolean).map(normalizeSan);
    if (played.length > tokens.length) return false;
    for (let i = 0; i < played.length; i += 1) {
      if (played[i] !== tokens[i]) return false;
    }
    return true;
  });
}

/** Opening book summary for a game's opening (family + common lines). */
export function getOpeningBook(eco?: string, ecoUrl?: string): { family: string; lines: string[] } {
  const opening = getOpeningInfo(eco, 6, ecoUrl);
  return { family: opening.family, lines: getOpeningBookLines(opening.family) };
}
