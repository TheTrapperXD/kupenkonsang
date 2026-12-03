/**
 * MBTI only changes behaviour weights and narration voice — never power.
 * Each trait is 0..1; 0.5 is neutral (mbti = null).
 *  - social:  E drifts to lively landmarks, I to cover     (E=0.75, I=0.25)
 *  - risk:    N heads for high-tier zones / supply drops, S stays modest (N=0.75, S=0.25)
 *  - loyalty: F allies and stays loyal, T betrays more       (F=0.75, T=0.25)
 *  - plan:    J plans (saves skills, focuses weak targets), P is unpredictable (J=0.75, P=0.25)
 */
export interface Traits {
  social: number;
  risk: number;
  loyalty: number;
  plan: number;
}

export const NEUTRAL: Traits = { social: 0.5, risk: 0.5, loyalty: 0.5, plan: 0.5 };

function isValidMbti(mbti: string | null | undefined): mbti is string {
  return !!mbti && /^[EI][SN][TF][JP]$/i.test(mbti);
}

export function traits(mbti: string | null | undefined): Traits {
  if (!isValidMbti(mbti)) return NEUTRAL;
  const m = mbti.toUpperCase();
  return {
    social: m[0] === 'E' ? 0.75 : 0.25,
    risk: m[1] === 'N' ? 0.75 : 0.25,
    loyalty: m[2] === 'F' ? 0.75 : 0.25,
    plan: m[3] === 'J' ? 0.75 : 0.25,
  };
}

/** Short description of narration voice for the AI. */
export function voice(mbti: string | null | undefined): string {
  if (!isValidMbti(mbti)) return 'neutral';
  const m = mbti.toUpperCase();
  return [
    m[0] === 'E' ? 'outgoing, loud' : 'quiet, reserved',
    m[1] === 'N' ? 'imaginative' : 'practical',
    m[2] === 'F' ? 'warm' : 'blunt',
    m[3] === 'J' ? 'methodical' : 'spontaneous',
  ].join(', ');
}
