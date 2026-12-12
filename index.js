const sdk = require("node-appwrite");

const client = new sdk.Client()
  .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
  .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
  .setKey(process.env.APPWRITE_API_KEY);

const databases = new sdk.Databases(client);

const DATABASE_ID = process.env.APPWRITE_DATABASE_ID;
const STUDENTS = process.env.STUDENTS_COLLECTION_ID;
const RESULTS = process.env.RESULTS_COLLECTION_ID;
const FEES = process.env.FEES_COLLECTION_ID;

const ADMIN_IDS = (process.env.ADMIN_USER_IDS || "")
  .split(",")
  .map(x => x.trim())
  .filter(Boolean);

function response(res, data, status = 200) {
  return res.json(data, status);
}

module.exports = async ({ req, res, log, error }) => {
  try {
    if (req.path === "/health" || req.path === "/") {
      return response(res, {
        success: true,
        institution: "UMCAT SCHOOL OF JOURNALISM AND MASS COMMUNICATION",
        service: "UMCAT-ACADEMIC-BACKEND",
        status: "online",
        version: "2.0.0",
        module: "Academic Administration"
      });
    }

    if (!DATABASE_ID || !STUDENTS || !RESULTS || !FEES) {
      return response(res, {
        success: false,
        message: "Database or collection environment variables are missing."
      }, 500);
    }

    // Verify the logged-in Appwrite user.
    const jwt = req.headers["x-appwrite-user-jwt"];

    if (!jwt) {
      return response(res, {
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

    if (!ADMIN_IDS.includes(user.$id)) {
      return response(res, {
        success: false,
        message: "You are not authorised to access administration."
      }, 403);
    }

    const method = req.method.toUpperCase();
    const path = req.path;
    const body = req.bodyJson || {};

    // STUDENT MANAGEMENT
    if (path === "/students" && method === "GET") {
      const result = await databases.listDocuments(
        DATABASE_ID,
        STUDENTS,
        [sdk.Query.limit(100), sdk.Query.orderDesc("$createdAt")]
      );

      return response(res, {
        success: true,
        students: result.documents,
        total: result.total
      });
    }

    if (path === "/students" && method === "POST") {
      if (!body.registration_number || !body.programme) {
        return response(res, {
          success: false,
          message: "Registration number and programme are required."
        }, 400);
      }

      const student = await databases.createDocument(
        DATABASE_ID,
        STUDENTS,
        sdk.ID.unique(),
        {
          registration_number: body.registration_number,
          programme: body.programme,
          academic_year: body.academic_year || "",
          phone: body.phone || "",
          email: body.email || "",
          account_status: body.account_status || "active",
          semester: body.semester || "",
          date_of_birth: body.date_of_birth || "",
          gender: body.gender || "",
          nationality: body.nationality || "",
          national_id: body.national_id || ""
        }
      );

      return response(res, {
        success: true,
        message: "Student registered successfully.",
        student
      }, 201);
    }

    // RESULTS MANAGEMENT
    if (path === "/results" && method === "GET") {
      const result = await databases.listDocuments(
        DATABASE_ID,
        RESULTS,
        [sdk.Query.limit(100), sdk.Query.orderDesc("$createdAt")]
      );

      return response(res, {
        success: true,
        results: result.documents,
        total: result.total
      });
    }

    if (path === "/results" && method === "POST") {
      const required = [
        "registration_number",
        "academic_year",
        "semester",
        "course_unit"
      ];

      for (const field of required) {
        if (!body[field]) {
          return response(res, {
            success: false,
            message: `${field} is required.`
          }, 400);
        }
      }

      const coursework = Number(body.coursework);
      const examination = Number(body.examination);

      if (
        !Number.isFinite(coursework) ||
        !Number.isFinite(examination) ||
        coursework < 0 || coursework > 40 ||
        examination < 0 || examination > 60
      ) {
        return response(res, {
          success: false,
          message: "Coursework must be 0–40 and examination 0–60."
        }, 400);
      }

      const total = coursework + examination;

      const grade =
        total >= 80 ? "A" :
        total >= 75 ? "B+" :
        total >= 70 ? "B" :
        total >= 65 ? "C+" :
        total >= 60 ? "C" :
        total >= 55 ? "D+" :
        total >= 50 ? "D" : "F";

      const gradePoint =
        total >= 80 ? 5 :
        total >= 75 ? 4.5 :
        total >= 70 ? 4 :
        total >= 65 ? 3.5 :
        total >= 60 ? 3 :
        total >= 55 ? 2.5 :
        total >= 50 ? 2 : 0;

      const record = await databases.createDocument(
        DATABASE_ID,
        RESULTS,
        sdk.ID.unique(),
        {
          registration_number: body.registration_number,
          academic_year: body.academic_year,
          semester: body.semester,
          course_unit: body.course_unit,
          coursework,
          examination,
          total,
          grade,
          grade_point: gradePoint,
          publication_status: "unpublished"
        }
      );

      return response(res, {
        success: true,
        message: "Result saved successfully.",
        result: record
      }, 201);
    }

    // FEES MANAGEMENT
    if (path === "/fees" && method === "GET") {
      const result = await databases.listDocuments(
        DATABASE_ID,
        FEES,
        [sdk.Query.limit(100), sdk.Query.orderDesc("$createdAt")]
      );

      return response(res, {
        success: true,
        fees: result.documents,
        total: result.total
      });
    }

    return response(res, {
      success: false,
      message: "API endpoint not found.",
      path
    }, 404);

  } catch (err) {
    error(err.message);

    return response(res, {
      success: false,
      message: err.message || "Academic backend error."
    }, 500);
  }
};
