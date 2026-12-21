// String unions shared by API and web. Kept as plain unions (not TS enums)
// so they serialise as-is over JSON.

export type Role = 'lead' | 'engineer';
export type RotaStatus = 'draft' | 'published';
export type SwapType = 'give' | 'trade';
export type SwapStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired' | 'invalid';

/** Visible markers on a shift. */
export type ShiftFlag = 'QUIET_HOURS_RELAXED' | 'COVERAGE_GAP' | 'SWAPPED' | 'LOCKED';

/** Why a member could not take a slot. */
export type ExclusionCode = 'HOLIDAY' | 'REST' | 'QUIET_HOURS' | 'INACTIVE';
