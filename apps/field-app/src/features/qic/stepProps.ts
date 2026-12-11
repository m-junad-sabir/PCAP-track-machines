import type { Lookups, QicDraft } from '../../lib/types';

export interface StepProps {
  draft: QicDraft;
  update: (patch: Partial<QicDraft>) => void;
  next: () => void;
  back: () => void;
  lookups?: Lookups;
  submit: () => Promise<void>;
}
