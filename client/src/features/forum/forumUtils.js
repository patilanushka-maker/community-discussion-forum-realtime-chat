export function canModifyPost(user, post) {
  if (!user || !post) {
    return false;
  }

  const authorId = post.authorId ?? post.author?.id;
  return (
    user.id === authorId ||
    user.role === 'ADMIN' ||
    user.role === 'MODERATOR'
  );
}

export function formatPostDate(isoDate) {
  if (!isoDate) {
    return '';
  }

  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
