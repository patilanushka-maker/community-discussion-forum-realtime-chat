import { POST_STATUSES, VOTE_VALUES } from '../../config/constants.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/AppError.js';

async function ensurePublishedPost(tx, postId) {
  const post = await tx.post.findFirst({
    where: {
      id: postId,
      status: POST_STATUSES.PUBLISHED,
    },
    select: { id: true },
  });

  if (!post) {
    throw new AppError('Post not found', 404);
  }
}

async function buildVoteSummary(tx, postId, userId = null) {
  const [upvotes, downvotes, existingVote] = await Promise.all([
    tx.vote.count({
      where: { postId, value: VOTE_VALUES.UPVOTE },
    }),
    tx.vote.count({
      where: { postId, value: VOTE_VALUES.DOWNVOTE },
    }),
    userId
      ? tx.vote.findUnique({
          where: { userId_postId: { userId, postId } },
          select: { value: true },
        })
      : Promise.resolve(null),
  ]);

  return {
    postId,
    upvotes,
    downvotes,
    score: upvotes - downvotes,
    userVote: existingVote ? existingVote.value : null,
  };
}

export async function getPostVotes(postId, userId = null) {
  await ensurePublishedPost(prisma, postId);
  return buildVoteSummary(prisma, postId, userId);
}

export async function castVote(postId, userId, value) {
  try {
    return await prisma.$transaction(async (tx) => {
      await ensurePublishedPost(tx, postId);

      const existing = await tx.vote.findUnique({
        where: { userId_postId: { userId, postId } },
      });

      let action;
      if (existing && existing.value === value) {
        await tx.vote.delete({
          where: { userId_postId: { userId, postId } },
        });
        action = 'removed';
      } else if (existing) {
        await tx.vote.update({
          where: { userId_postId: { userId, postId } },
          data: { value },
        });
        action = 'updated';
      } else {
        await tx.vote.create({
          data: { userId, postId, value },
        });
        action = 'created';
      }

      const summary = await buildVoteSummary(tx, postId, userId);
      return { ...summary, action };
    });
  } catch (error) {
    if (error?.code === 'P2002') {
      throw new AppError(
        'Concurrent vote request detected; please try again',
        409
      );
    }
    throw error;
  }
}
