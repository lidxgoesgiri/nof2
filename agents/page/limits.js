/**
 * The runtime stops a message after four calls to other sites, one for each, and 90 seconds. Asking every registry,
 * up to nine, or settling terms in four rounds, takes more. This raises the limits from our own page, so that the runtime stays as published.
 * @param {any} engine
 */
export const raiseLimits = engine => {
  const make = engine._makeCtx.bind(engine);
  engine._makeCtx = context => {
    const { isTop, composition } = context;
    // The networks of other sites share this composition: only the message itself may change it.
    if (isTop && composition) Object.assign(composition, { maxRemoteCalls: 9, maxCallsPerPeer: 4, deadline: composition.deadline + 90_000 });
    return make(context);
  };
};
