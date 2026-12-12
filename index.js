const sdk = require("node-appwrite");

// ============================================================
// UMCAT SCHOOL OF JOURNALISM AND MASS COMMUNICATION
// ACADEMIC ADMINISTRATION BACKEND
// FINAL CONSOLIDATED BACKEND VERSION 5.0.0
// ============================================================

// 1. INSTITUTION CONFIGURATION

const INSTITUTION =
  "UMCAT SCHOOL OF JOURNALISM AND MASS COMMUNICATION";

const SERVICE = "UMCAT-ACADEMIC-BACKEND";
const VERSION = "5.0.0";

const ALLOWED_ORIGIN =
  "https://jamesnyarangotv.github.io";

// 2. APPWRITE DATABASE CONFIGURATION

const DATABASE_ID =
  process.env.APPWRITE_DATABASE_ID ||
  "6b1d40cc0006ad40a853";

const COLLECTIONS = {
  students: "6b1d410a00129f615a27",
  fees: "6b1d45fd003461fc704a",
  results: "6b1d48ac00126d2a64c3"
};

// 3. ADMINISTRATOR CONFIGURATION

const DEFAULT_ADMIN_ID =
  "6b1d864e000a59461835";

const ADMIN_IDS = [
  DEFAULT_ADMIN_ID,
  ...(process.env.APPWRITE_ADMIN_USER_ID || "").split(","),
  ...(process.env.ADMIN_USER_IDS || "").split(",")
]
  .map(id => id.trim())
  .filter(Boolean);

// 4. APPWRITE CONNECTION

const client = new sdk.Client()
  .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
  .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
  .setKey(process.env.APPWRITE_API_KEY);

const databases = new sdk.Databases(client);

// ============================================================
// MAIN FUNCTION
// ============================================================

module.exports = async ({ req, res, log, error }) => {

  const origin = req.headers.origin || "";

  const corsHeaders = {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods":
      "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, X-Appwrite-User-JWT",
    "Access-Control-Max-Age": "86400",
    "Access-Control-Allow-Credentials": "true",
    "Vary": "Origin",
    "Cache-Control": "no-store"
  };

  const json = (data, status = 200) => {
    return res.json(data, status, corsHeaders);
  };

  const fail = (message, status = 400) => {
    return json({
      success: false,
      message
    }, status);
  };

  try {

    // ========================================================
    // CORS
    // ========================================================

    if (req.method.toUpperCase() === "OPTIONS") {
      if (origin && origin !== ALLOWED_ORIGIN) {
        return res.send("", 403, corsHeaders);
      }

      return res.send("", 204, corsHeaders);
    }

    if (origin && origin !== ALLOWED_ORIGIN) {
      return fail("Origin not permitted.", 403);
    }

    // ========================================================
    // HEALTH CHECK
    // ========================================================

    if (
      req.path === "/" ||
      req.path === "/health"
    ) {
      return json({
        success: true,
        institution: INSTITUTION,
        service: SERVICE,
        status: "online",
        version: VERSION,
        modules: [
          "Administrator Authentication",
          "Student Management",
          "Results Management",
          "Fees Management",
          "Transcript Management",
          "Academic Marks Ledger"
        ]
      });
    }

    // ========================================================
    // CONFIGURATION VALIDATION
    // ========================================================

    if (
      !process.env.APPWRITE_FUNCTION_API_ENDPOINT ||
      !process.env.APPWRITE_FUNCTION_PROJECT_ID ||
      !process.env.APPWRITE_API_KEY ||
      !DATABASE_ID
    ) {
      return fail(
        "Appwrite environment configuration is incomplete.",
        500
      );
    }

    // ========================================================
    // ADMINISTRATOR AUTHENTICATION
    // ========================================================

    const jwt =
      req.headers["x-appwrite-user-jwt"];

    if (!jwt) {
      return fail(
        "Administrator authentication required.",
        401
      );
    }

    const authClient = new sdk.Client()
      .setEndpoint(
        process.env.APPWRITE_FUNCTION_API_ENDPOINT
      )
      .setProject(
        process.env.APPWRITE_FUNCTION_PROJECT_ID
      )
      .setJWT(jwt);

    const account = new sdk.Account(authClient);

    const user = await account.get();

    if (!ADMIN_IDS.includes(user.$id)) {
      return fail(
        "Administrator access denied.",
        403
      );
    }

    // ========================================================
    // REQUEST INFORMATION
    // ========================================================

    const method = req.method.toUpperCase();

    const path =
      (req.path || "/").replace(/\/+$/, "") || "/";

    const body = req.bodyJson || {};
    const query = req.query || {};

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return fail("Invalid request body.");
    }

    const getId = () => {
      const parts = path.split("/");
      return decodeURIComponent(parts[parts.length - 1]);
    };

    const isCollectionRoute = name =>
      path === `/admin/${name}`;

    const isItemRoute = name =>
      path.startsWith(`/admin/${name}/`) &&
      path.split("/").length === 4 &&
      Boolean(getId());

    // ========================================================
    // DATABASE HELPERS
    // ========================================================

    const listRecords = async collectionId => {

      const result = await databases.listDocuments(
        DATABASE_ID,
        collectionId,
        [
          sdk.Query.limit(100)
        ]
      );

      return result.documents;
    };

    const createRecord = async (
      collectionId,
      data
    ) => {

      return await databases.createDocument(
        DATABASE_ID,
        collectionId,
        sdk.ID.unique(),
        data
      );
    };

    const getRecord = async (
      collectionId,
      id
    ) => {

      return await databases.getDocument(
        DATABASE_ID,
        collectionId,
        id
      );
    };

    const updateRecord = async (
      collectionId,
      id,
      data
    ) => {

      return await databases.updateDocument(
        DATABASE_ID,
        collectionId,
        id,
        data
      );
    };

    const deleteRecord = async (
      collectionId,
      id
    ) => {

      return await databases.deleteDocument(
        DATABASE_ID,
        collectionId,
        id
      );
    };

    const requireBody = () => {
      return Object.keys(body).length > 0;
    };

    // ========================================================
    // STUDENT MANAGEMENT
    // ========================================================

    if (isCollectionRoute("students")) {

      if (method === "GET") {

        const students = await listRecords(
          COLLECTIONS.students
        );

        return json({
          success: true,
          total: students.length,
          students
        });
      }

      if (method === "POST") {

        if (!requireBody()) {
          return fail(
            "Student information is required."
          );
        }

        const student = await createRecord(
          COLLECTIONS.students,
          body
        );

        return json({
          success: true,
          message: "Student registered successfully.",
          student
        }, 201);
      }

      return fail("Method not allowed.", 405);
    }

    if (isItemRoute("students")) {

      const id = getId();

      if (method === "GET") {

        const student = await getRecord(
          COLLECTIONS.students,
          id
        );

        return json({
          success: true,
          student
        });
      }

      if (
        method === "PATCH" ||
        method === "PUT"
      ) {

        if (!requireBody()) {
          return fail(
            "Updated student information is required."
          );
        }

        const student = await updateRecord(
          COLLECTIONS.students,
          id,
          body
        );

        return json({
          success: true,
          message: "Student record updated successfully.",
          student
        });
      }

      if (method === "DELETE") {

        await deleteRecord(
          COLLECTIONS.students,
          id
        );

        return json({
          success: true,
          message: "Student record deleted successfully."
        });
      }

      return fail("Method not allowed.", 405);
    }

    // ========================================================
    // RESULTS MANAGEMENT
    // ========================================================

    if (isCollectionRoute("results")) {

      if (method === "GET") {

        const results = await listRecords(
          COLLECTIONS.results
        );

        return json({
          success: true,
          total: results.length,
          results
        });
      }

      if (method === "POST") {

        if (!requireBody()) {
          return fail(
            "Academic result information is required."
          );
        }

        const result = await createRecord(
          COLLECTIONS.results,
          body
        );

        return json({
          success: true,
          message: "Academic result saved successfully.",
          result
        }, 201);
      }

      return fail("Method not allowed.", 405);
    }

    if (isItemRoute("results")) {

      const id = getId();

      if (method === "GET") {

        const result = await getRecord(
          COLLECTIONS.results,
          id
        );

        return json({
          success: true,
          result
        });
      }

      if (
        method === "PATCH" ||
        method === "PUT"
      ) {

        if (!requireBody()) {
          return fail(
            "Updated result information is required."
          );
        }

        const result = await updateRecord(
          COLLECTIONS.results,
          id,
          body
        );

        return json({
          success: true,
          message: "Academic result updated successfully.",
          result
        });
      }

      if (method === "DELETE") {

        await deleteRecord(
          COLLECTIONS.results,
          id
        );

        return json({
          success: true,
          message: "Academic result deleted successfully."
        });
      }

      return fail("Method not allowed.", 405);
    }

    // ========================================================
    // FEES MANAGEMENT
    // ========================================================

    if (isCollectionRoute("fees")) {

      if (method === "GET") {

        const fees = await listRecords(
          COLLECTIONS.fees
        );

        return json({
          success: true,
          total: fees.length,
          fees
        });
      }

      if (method === "POST") {

        if (!requireBody()) {
          return fail(
            "Student fees information is required."
          );
        }

        const fee = await createRecord(
          COLLECTIONS.fees,
          body
        );

        return json({
          success: true,
          message: "Fees record saved successfully.",
          fee
        }, 201);
      }

      return fail("Method not allowed.", 405);
    }

    if (isItemRoute("fees")) {

      const id = getId();

      if (method === "GET") {

        const fee = await getRecord(
          COLLECTIONS.fees,
          id
        );

        return json({
          success: true,
          fee
        });
      }

      if (
        method === "PATCH" ||
        method === "PUT"
      ) {

        if (!requireBody()) {
          return fail(
            "Updated fees information is required."
          );
        }

        const fee = await updateRecord(
          COLLECTIONS.fees,
          id,
          body
        );

        return json({
          success: true,
          message: "Fees record updated successfully.",
          fee
        });
      }

      if (method === "DELETE") {

        await deleteRecord(
          COLLECTIONS.fees,
          id
        );

        return json({
          success: true,
          message: "Fees record deleted successfully."
        });
      }

      return fail("Method not allowed.", 405);
    }

    // ========================================================
    // TRANSCRIPT MANAGEMENT
    // ========================================================

    if (path === "/admin/transcript") {

      if (method !== "GET") {
        return fail("Method not allowed.", 405);
      }

      const studentId =
        query.studentId ||
        query.student_id;

      if (!studentId) {
        return fail(
          "Student document ID is required."
        );
      }

      const student = await getRecord(
        COLLECTIONS.students,
        studentId
      );

      const resultSet =
        await databases.listDocuments(
          DATABASE_ID,
          COLLECTIONS.results,
          [
            sdk.Query.equal(
              "student_id",
              studentId
            ),
            sdk.Query.limit(100)
          ]
        );

      return json({
        success: true,
        institution: INSTITUTION,
        document: "ACADEMIC TRANSCRIPT",
        student,
        results: resultSet.documents
      });
    }

    // ========================================================
    // ACADEMIC MARKS LEDGER
    // ========================================================

    if (path === "/admin/ledger") {

      if (method !== "GET") {
        return fail("Method not allowed.", 405);
      }

      const studentId =
        query.studentId ||
        query.student_id;

      if (!studentId) {
        return fail(
          "Student document ID is required."
        );
      }

      const student = await getRecord(
        COLLECTIONS.students,
        studentId
      );

      const resultSet =
        await databases.listDocuments(
          DATABASE_ID,
          COLLECTIONS.results,
          [
            sdk.Query.equal(
              "student_id",
              studentId
            ),
            sdk.Query.limit(100)
          ]
        );

      return json({
        success: true,
        institution: INSTITUTION,
        document: "ACADEMIC MARKS LEDGER",
        student,
        results: resultSet.documents
      });
    }

    // ========================================================
    // UNKNOWN ROUTES
    // ========================================================

    return fail(
      "Academic API route not found.",
      404
    );

  } catch (err) {

    if (typeof error === "function") {
      error(err.message || String(err));
    }

    if (typeof log === "function") {
      log("UMCAT backend request failed.");
    }

    const status =
      Number(err.code) >= 400 &&
      Number(err.code) <= 599
        ? Number(err.code)
        : 500;

    return json({
      success: false,
      message:
        status === 500
          ? "An internal academic backend error occurred."
          : (err.message || "Request failed."),
      code: status
    }, status);
  }
};
