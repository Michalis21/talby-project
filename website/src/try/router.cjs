// The real Talby router, for the "Try your own words" box. It only says what Talby would do; nothing runs or is sent.
const { interpretRequest } = require('../../../src/core/request-routing.cjs');
window.talbyRoute = interpretRequest;
