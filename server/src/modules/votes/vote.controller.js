import {
  castVote as castVoteService,
  getPostVotes as getPostVotesService,
} from './vote.service.js';
import { parsePostId, validateVoteInput } from './vote.validator.js';

export async function getPostVotes(req, res, next) {
  try {
    const postId = parsePostId(req.params.postId);
    const userId = req.user ? req.user.id : null;
    const votes = await getPostVotesService(postId, userId);

    return res.status(200).json({
      status: 'ok',
      message: 'Votes retrieved',
      data: votes,
    });
  } catch (error) {
    return next(error);
  }
}

export async function voteOnPost(req, res, next) {
  try {
    const postId = parsePostId(req.params.postId);
    const { value } = validateVoteInput(req.body);
    const result = await castVoteService(postId, req.user.id, value);

    return res.status(200).json({
      status: 'ok',
      message: `Vote ${result.action}`,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}
