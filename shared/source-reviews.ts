export type SourceReview = {
  id: string;
  reference: string;
  url: string;
  applicableDate: string;
  officialCheckDate: string;
  conclusion: string;
  reviewer: string;
  reviewerId: string;
  reviewedAt: string;
  article?: { id: string; content: string; nota: string; exportDate: string };
};
export type VersionPreview = {
  id: string;
  title: string;
  text: string;
  citedArticles: string[];
  reviews: SourceReview[];
};
