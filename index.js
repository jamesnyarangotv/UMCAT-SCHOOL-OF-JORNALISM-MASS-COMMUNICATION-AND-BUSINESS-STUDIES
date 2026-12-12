const sdk = require("node-appwrite");

const client = new sdk.Client();

client
  .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
  .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
  .setKey(process.env.APPWRITE_API_KEY);

const databases = new sdk.Databases(client);

module.exports = async ({ req, res, log, error }) => {
  try {
    const databaseId = process.env.APPWRITE_DATABASE_ID;

    if (!databaseId) {
      return res.json({
        success: false,
        message: "Database configuration is missing."
      }, 500);
    }

    return res.json({
      success: true,
      institution: "UMCAT SCHOOL OF JOURNALISM AND MASS COMMUNICATION",
      service: "UMCAT Academic Backend",
      status: "Backend is running",
      database: databaseId,
      endpoints: [
        "student-login",
        "student-results",
        "transcript",
        "marks-ledger",
        "fees",
        "timetable"
      ]
    });
  } catch (err) {
    error(err.message);

    return res.json({
      success: false,
      message: "Backend error."
    }, 500);
  }
};
