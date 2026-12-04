import { reddit } from '@devvit/web/server';
import type { PostDigest } from '../core/digest';
import type { SubmitPost } from '../core/post';

/** The daily post is a custom post of this app, posted by the app account. */
export const submitPost: SubmitPost = (options) =>
  reddit.submitCustomPost(options);

const isPostId = (id: string): id is `t3_${string}` => id.startsWith('t3_');

/** The daily digest: an app comment under the post, pinned as a moderator comment. */
export const postDigest: PostDigest = async (postId, text) => {
  if (!isPostId(postId)) throw new Error(`Not a post id: ${postId}`);
  const comment = await reddit.submitComment({ id: postId, text });
  return { id: comment.id, pin: () => comment.distinguish(true) };
};
