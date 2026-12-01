"use strict";

require("dotenv").config({ path: require("node:path").resolve(__dirname, "..", ".env") });
const app = require("../index");

const port = Number(process.env.PORT || 3000);
app.listen(port, "127.0.0.1", () => {
  console.log("THE MARKETS server listening on http://127.0.0.1:" + port);
});
