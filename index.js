const sdk = require("node-appwrite");

// ============================================================
// UMCAT SCHOOL OF JOURNALISM AND MASS COMMUNICATION
// ACADEMIC ADMINISTRATION BACKEND
// FINAL CONSOLIDATED VERSION 5.0.0
// ============================================================

// APPWRITE CONNECTION
const client = new sdk.Client()
  .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
  .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
  .setKey(process.env.APPWRITE_API_KEY);

const databases = new sdk.Databases(client);

// INSTITUTION
const INSTITUTION =
  "UMCAT SCHOOL OF JOURNALISM AND MASS COMMUNICATION";

// DATABASE
const DATABASE_ID = process.env.APPWRITE_DATABASE_ID;

// EXISTING COLLECTION IDS
const COLLECTIONS = {
  students: "6b1d410a00129f615a27",
  fees: "6b1d45fd003461fc704a",
  results: "6b1d48ac00126d2a64c3"
};

// GITHUB PAGES ORIGIN
const ALLOWED_ORIGIN =
  "https://jamesnyarangotv.github.io";

// ============================================================
// RESPONSE HELPERS
// ============================================================

module.exports = async ({ req, res, log, error }) => {

  const origin = req.headers.origin || "";

  const corsHeaders = {
    "Access-Control-Allow-Origin":
      origin === ALLOWED_ORIGIN ? origin : ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods":
      "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, X-Appwrite-User-JWT",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };

  const send = (data, status = 200) =>
    res.json(data, status, corsHeaders);

  const fail = (message, status = 400) =>
    send({
      success: false,
      message
    }, status);

  try {

    // ========================================================
    // CORS PREFLIGHT
    // ========================================================

    if (req.method.toUpperCase() === "OPTIONS") {
      return res.send("", 204, corsHeaders);
    }

    // ========================================================
    // HEALTH CHECK
    // ========================================================

    if (
      req.path === "/" ||
      req.path === "/health"
    ) {
      return send({
        success: true,
        institution: INSTITUTION,
        service: "UMCAT-ACADEMIC-BACKEND",
        status: "online",
        version: "5.0.0",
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
    // CONFIGURATION CHECK
    // ========================================================

    if (
      !DATABASE_ID ||
      !process.env.APPWRITE_API_KEY ||
      !process.env.APPWRITE_FUNCTION_API_ENDPOINT ||
      !process.env.APPWRITE_FUNCTION_PROJECT_ID
    ) {
      return fail(
        "Appwrite backend configuration is incomplete.",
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
      .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
      .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
      .setJWT(jwt);

    const account = new sdk.Account(authClient);
    const user = await account.get();

    const allowedAdminIds = [
      process.env.APPWRITE_ADMIN_USER_ID,
      ...(process.env.ADMIN_USER_IDS || "").split(",")
    ]
      .map(id => (id || "").trim())
      .filter(Boolean);

    if (!allowedAdminIds.includes(user.$id)) {
      return fail(
        "Administrator access denied.",
        403
      );
    }

    // ========================================================
    // REQUEST HELPERS
    // ========================================================

    const method = req.method.toUpperCase();

    const path = (req.path || "/")
      .replace(/\/+$/, "") || "/";

    const body = req.bodyJson || {};

    const query = req.query || {};

    const getId = () => {
      const parts = path.split("/");
      return parts[parts.length - 1];
    };

    const isCollectionRoute = (name) =>
      path === `/admin/${name}`;

    const isItemRoute = (name) =>
      path.startsWith(`/admin/${name}/`) &&
      getId() !== name;

    const listRecords = async (collectionId) => {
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

    // ========================================================
    // STUDENT MANAGEMENT
    // ========================================================

    if (isCollectionRoute("students")) {

      if (method === "GET") {
        const students =
          await listRecords(COLLECTIONS.students);

        return send({
          success: true,
          total: students.length,
          students
        });
      }

      if (method === "POST") {

        if (!Object.keys(body).length) {
          return fail("Student information is required.");
        }

        const student =
          await createRecord(
            COLLECTIONS.students,
            body
          );

        return send({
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
        const student =
          await databases.getDocument(
            DATABASE_ID,
            COLLECTIONS.students,
            id
          );

        return send({
          success: true,
          student
        });
      }

      if (
        method === "PATCH" ||
        method === "PUT"
      ) {
        const student =
          await updateRecord(
            COLLECTIONS.students,
            id,
            body
          );

        return send({
          success: true,
          message: "Student record updated.",
          student
        });
      }

      if (method === "DELETE") {
        await deleteRecord(
          COLLECTIONS.students,
          id
        );

        return send({
          success: true,
          message: "Student record deleted."
        });
      }

      return fail("Method not allowed.", 405);
    }

    // ========================================================
    // RESULTS MANAGEMENT
    // ========================================================

    if (isCollectionRoute("results")) {

      if (method === "GET") {
        const results =
          await listRecords(COLLECTIONS.results);

        return send({
          success: true,
          total: results.length,
          results
        });
      }

      if (method === "POST") {

        if (!Object.keys(body).length) {
          return fail("Result information is required.");
        }

        const result =
          await createRecord(
            COLLECTIONS.results,
            body
          );

        return send({
          success: true,
          message: "Result saved successfully.",
          result
        }, 201);
      }

      return fail("Method not allowed.", 405);
    }

    if (isItemRoute("results")) {

      const id = getId();

      if (method === "GET") {
        const result =
          await databases.getDocument(
            DATABASE_ID,
            COLLECTIONS.results,
            id
          );

        return send({
          success: true,
          result
        });
      }

      if (
        method === "PATCH" ||
        method === "PUT"
      ) {
        const result =
          await updateRecord(
            COLLECTIONS.results,
            id,
            body
          );

        return send({
          success: true,
          message: "Result updated successfully.",
          result
        });
      }

      if (method === "DELETE") {
        await deleteRecord(
          COLLECTIONS.results,
          id
        );

        return send({
          success: true,
          message: "Result deleted successfully."
        });
      }

      return fail("Method not allowed.", 405);
    }

    // ========================================================
    // FEES MANAGEMENT
    // ========================================================

    if (isCollectionRoute("fees")) {

      if (method === "GET") {
        const fees =
          await listRecords(COLLECTIONS.fees);

        return send({
          success: true,
          total: fees.length,
          fees
        });
      }

      if (method === "POST") {

        if (!Object.keys(body).length) {
          return fail("Fees information is required.");
        }

        const fee =
          await createRecord(
            COLLECTIONS.fees,
            body
          );

        return send({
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
        const fee =
          await databases.getDocument(
            DATABASE_ID,
            COLLECTIONS.fees,
            id
          );

        return send({
          success: true,
          fee
        });
      }

      if (
        method === "PATCH" ||
        method === "PUT"
      ) {
        const fee =
          await updateRecord(
            COLLECTIONS.fees,
            id,
            body
          );

        return send({
          success: true,
          message: "Fees record updated.",
          fee
        });
      }

      if (method === "DELETE") {
        await deleteRecord(
          COLLECTIONS.fees,
          id
        );

        return send({
          success: true,
          message: "Fees record deleted."
        });
      }

      return fail("Method not allowed.", 405);
    }

    // ========================================================
    // STUDENT TRANSCRIPT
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
          "Student ID is required."
        );
      }

      const student =
        await databases.getDocument(
          DATABASE_ID,
          COLLECTIONS.students,
          studentId
        );

      const results =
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

      return send({
        success: true,
        institution: INSTITUTION,
        document: "ACADEMIC TRANSCRIPT",
        student,
        results: results.documents
      });
    }

    // ========================================================
    // STUDENT ACADEMIC MARKS LEDGER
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
          "Student ID is required."
        );
      }

      const student =
        await databases.getDocument(
          DATABASE_ID,
          COLLECTIONS.students,
          studentId
        );

      const results =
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

      return send({
        success: true,
        institution: INSTITUTION,
        document: "ACADEMIC MARKS LEDGER",
        student,
        results: results.documents
      });
    }

    // ========================================================
    // UNKNOWN ROUTE
    // ========================================================

    return fail(
      "The requested academic API route was not found.",
      404
    );

  } catch (err) {

    error(err);

    const message =
      err && err.message
        ? err.message
        : "Unknown backend error.";

    const status =
      err && err.code
        ? err.code
        : 500;

    return res.json({
      success: false,
      message
    }, status, corsHeaders);
  }
};
