export interface Change { d: string; id: number; c: 'new' | 'repealed' | 'renamed' | 'gone'; of?: number; was?: string }
interface Row { id: number; t: string; y: string; r: boolean; k: string }
export function amendsWhich(title: string, laws: Row[], self?: number): number | undefined;
export function since(changes: Change[], day: string): Change[];
export function daysBefore(day: string, n: number): string;
export function touching(changes: Change[], starred: Set<number>): Change[];
export function entries(today: string, lists: { added: Row[]; repealed: Row[]; renamed: Row[]; gone: Row[] }, rows: Row[], before: Map<number, Row>): Change[];
