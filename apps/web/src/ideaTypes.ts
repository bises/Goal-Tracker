export type ReviewStatus = 'INBOX' | 'LATER' | 'DROPPED';
export type IdeaStatus = ReviewStatus | 'COMMITTED';

export interface Idea {
  id: string;
  title: string;
  originalText: string;
  project: string | null;
  nextStep: string | null;
  status: IdeaStatus;
  revision: number;
  proposedGoalId: string | null;
  committedTaskId: string | null;
  committedTask: { title: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface IdeaUpdate {
  id: string;
  source: 'WEB' | 'AGENT';
  sourceName: string | null;
  sourceUrl: string | null;
  body: string;
  nextStep: string | null;
  changesNextStep: boolean;
  createdAt: string;
}

export interface IdeaDetail extends Idea {
  updates: IdeaUpdate[];
  hasMore: boolean;
}

export interface IdeaReview {
  revision: number;
  title: string;
  project: string | null;
  nextStep: string | null;
  proposedGoalId: string | null;
  status: ReviewStatus;
}
