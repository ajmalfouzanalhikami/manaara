/* The deploy gets the real rules here; in the source tree this re-exports them
   so the endpoint's import resolves while it is being written and tested. */
export * from '../../tools/fence-rules.mjs';
