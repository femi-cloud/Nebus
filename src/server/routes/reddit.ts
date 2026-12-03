import { reddit } from '@devvit/web/server';
import type { SubmitPost } from '../core/post';

/** The daily post is a custom post of this app, posted by the app account. */
export const submitPost: SubmitPost = (options) =>
  reddit.submitCustomPost(options);
