const sdk = require("node-appwrite");

const client = new sdk.Client()
  .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
  .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
  .setKey(process.env.APPWRITE_API_KEY);

const databases = new sdk.Databases(client);

const ALLOWED_ORIGIN =
  "https://jamesnyarangotv.github.io";

module.exports = async ({ req, res, log, error }) => {
  const origin = req.headers.origin || "";

  const headers = {
    "Access-Control-Allow-Origin":
      origin === ALLOWED_ORIGIN ? origin : ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, X-Appwrite-User-JWT",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };

  const json = (data, status = 200) =>
    res.json(data, status, headers);

  try {
    if (req.method.toUpperCase() === "OPTIONS") {
      return res.send("", 204, headers);
    }

    const databaseId = process.env.APPWRITE_DATABASE_ID;

    if (req.path === "/" || req.path === "/health") {
      return json({
        success: true,
        institution: "UMCAT SCHOOL OF JOURNALISM AND MASS COMMUNICATION",
        service: "UMCAT-ACADEMIC-BACKEND",
        status: "online",
        version: "2.0.0",
        module: "Academic Administration"
      });
    }

    if (!databaseId) {
      return json({
        success: false,
        message: "Database configuration is missing."
      }, 500);
    }

    const jwt = req.headers["x-appwrite-user-jwt"];

    if (!jwt) {
      return json({
        success: false,
        message: "Administrator authentication required."
      }, 401);
    }

    const authClient = new sdk.Client()
      .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
      .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
      .setJWT(jwt);

    const account = new sdk.Account(authClient);
    const user = await account.get();

    const adminIds = (process.env.ADMIN_USER_IDS || "")
      .split(",")
      .map(id => id.trim());

    if (!adminIds.includes(user.$id)) {
      return json({
        success: false,
        message: "Administrator access denied."
      }, 403);
    }

    return json({
      success: false,
      message: "Academic API routes must be configured."
    }, 404);

  } catch (err) {
    error(err.message);
    return json({
      success: false,
      message: "Backend error: " + err.message
    }, 500);
  }
};
