export interface NotificationTarget {
  url?: string;
  openInNewTab: boolean;
}

export const buildReviewPageLink = (documentId: string | number) => `/review/documents/${documentId}`;

export const isReviewPageLink = (link?: string) => Boolean(link && /^\/review\/documents\/[^/]+/.test(link));

export const extractDocumentIdFromLink = (link?: string) => {
  if (!link) {
    return undefined;
  }
  const matched = link.match(/\/documents\/([^/?#]+)/);
  return matched?.[1];
};

export const resolveNotificationTarget = (notification: {
  type?: string;
  link?: string;
  documentId?: string | number;
  canReview?: boolean;
}): NotificationTarget => {
  const canReview = notification.canReview ?? true;
  const docId =
    notification.documentId !== undefined &&
    notification.documentId !== null &&
    String(notification.documentId).trim() !== ''
      ? String(notification.documentId).trim()
      : extractDocumentIdFromLink(notification.link);

  const wantsReviewPage =
    notification.type === 'review' ||
    (!notification.type && isReviewPageLink(notification.link));

  if (wantsReviewPage) {
    if (canReview) {
      if (isReviewPageLink(notification.link)) {
        return {
          url: notification.link,
          openInNewTab: true,
        };
      }
      if (docId) {
        return {
          url: buildReviewPageLink(docId),
          openInNewTab: true,
        };
      }
    } else if (docId) {
      return {
        url: `/documents/${docId}`,
        openInNewTab: false,
      };
    }
  }

  const fallbackDocUrl = docId ? `/documents/${docId}` : undefined;
  const safeUrl =
    isReviewPageLink(notification.link) && !canReview
      ? fallbackDocUrl
      : notification.link || fallbackDocUrl;

  return {
    url: safeUrl,
    openInNewTab: false,
  };
};
