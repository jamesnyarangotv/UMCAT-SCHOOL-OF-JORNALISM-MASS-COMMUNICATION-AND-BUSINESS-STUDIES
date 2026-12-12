const sdk = require("node-appwrite");

// ======================================================
// UMCAT SCHOOL OF JOURNALISM AND MASS COMMUNICATION
// ACADEMIC MANAGEMENT SYSTEM
// RESULTS MANAGEMENT BACKEND
// ======================================================

const DATABASE_ID = process.env.APPWRITE_DATABASE_ID;
const RESULTS_TABLE_ID = "6b1d48ac00126d2a64c3";
const ADMIN_ID = process.env.APPWRITE_ADMIN_USER_ID;

const INSTITUTION =
  "UMCAT SCHOOL OF JOURNALISM AND MASS COMMUNICATION";

// ======================================================
// GRADING SYSTEM
// ======================================================

const GRADES = [
  { min: 80, grade: "A", points: 5.0 },
  { min: 75, grade: "B+", points: 4.5 },
  { min: 70, grade: "B", points: 4.0 },
  { min: 65, grade: "C+", points: 3.5 },
  { min: 60, grade: "C", points: 3.0 },
  { min: 55, grade: "D+", points: 2.5 },
  { min: 50, grade: "D", points: 2.0 },
  { min: 0, grade: "F", points: 0.0 }
];

function gradeResult(marks) {
  if (marks === null || marks === undefined || marks === "") {
    return {
      grade: "MS",
      points: null,
      status: "MISSING"
    };
  }

  const value = Number(marks);

  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new Error("Marks must be between 0 and 100.");
  }

  const result = GRADES.find(g => value >= g.min);

  return {
    grade: result.grade,
    points: result.points,
    status: value < 50 ? "RETAKE" : "PASS"
  };
}

// ======================================================
// GPA AND CGPA CALCULATIONS
// ======================================================

function calculateGPA(rows) {
  let weightedPoints = 0;
  let totalCredits = 0;

  for (const row of rows) {
    if (row.grade === "MS") continue;

    const credits = Number(row.credit_units);

    const grade = GRADES.find(
      g => g.grade === row.grade
    );

    if (
      !grade ||
      !Number.isFinite(credits) ||
      credits <= 0
    ) {
      continue;
    }

    weightedPoints += credits * grade.points;
    totalCredits += credits;
  }

  return totalCredits > 0
    ? Number((weightedPoints / totalCredits).toFixed(2))
    : null;
}

// ======================================================
// APPWRITE CONNECTION
// ======================================================

function createClient() {
  return new sdk.Client()
    .setEndpoint(process.env.APPWRITE_ENDPOINT)
    .setProject(process.env.APPWRITE_PROJECT_ID)
    .setKey(process.env.APPWRITE_API_KEY);
}

// ======================================================
// ADMINISTRATOR AUTHENTICATION
// ======================================================

async function authenticateAdmin(req) {
  const headers = req.headers || {};

  const jwt =
    headers["x-appwrite-user-jwt"] ||
    headers["X-Appwrite-User-JWT"];

  if (!jwt) {
    throw new Error(
      "Please sign in before accessing administration."
    );
  }

  const authClient = new sdk.Client()
    .setEndpoint(process.env.APPWRITE_ENDPOINT)
    .setProject(process.env.APPWRITE_PROJECT_ID)
    .setJWT(jwt);

  const account = new sdk.Account(authClient);

  const user = await account.get();

  if (!ADMIN_ID || user.$id !== ADMIN_ID) {
    throw new Error("Administrator access denied.");
  }

  return user;
}

// ======================================================
// REQUEST BODY
// ======================================================

function getBody(req) {
  if (
    req.bodyJson &&
    typeof req.bodyJson === "object"
  ) {
    return req.bodyJson;
  }

  if (
    typeof req.bodyText === "string" &&
    req.bodyText.trim()
  ) {
    return JSON.parse(req.bodyText);
  }

  return {};
}

function requireText(value, field) {
  if (
    typeof value !== "string" ||
    !value.trim()
  ) {
    throw new Error(`${field} is required.`);
  }

  return value.trim();
}

// ======================================================
// PAGINATION
// ======================================================

async function listAllRows(db, filters) {
  let rows = [];
  let offset = 0;

  while (true) {
    const result = await db.listRows({
      databaseId: DATABASE_ID,
      tableId: RESULTS_TABLE_ID,
      queries: [
        ...filters,
        sdk.Query.limit(100),
        sdk.Query.offset(offset)
      ]
    });

    rows = rows.concat(result.rows);

    if (result.rows.length < 100) break;

    offset += 100;
  }

  return rows;
}

async function getStudentRows(db, registrationNumber) {
  return listAllRows(db, [
    sdk.Query.equal(
      "registration_number",
      [registrationNumber]
    )
  ]);
}

async function getPeriodRows(
  db,
  registrationNumber,
  academicYear,
  semester
) {
  return listAllRows(db, [
    sdk.Query.equal(
      "registration_number",
      [registrationNumber]
    ),
    sdk.Query.equal(
      "academic_year",
      [academicYear]
    ),
    sdk.Query.equal(
      "semester",
      [semester]
    )
  ]);
}

// ======================================================
// GPA AND CGPA RECALCULATION
// ======================================================

async function recalculateStudent(
  db,
  registrationNumber
) {
  const rows = await getStudentRows(
    db,
    registrationNumber
  );

  const semesterGroups = {};

  for (const row of rows) {
    const key =
      `${row.academic_year}|${row.semester}`;

    if (!semesterGroups[key]) {
      semesterGroups[key] = [];
    }

    semesterGroups[key].push(row);
  }

  const cumulativeGPA = calculateGPA(rows);

  for (const row of rows) {
    const key =
      `${row.academic_year}|${row.semester}`;

    const semesterGPA = calculateGPA(
      semesterGroups[key]
    );

    await db.updateRow({
      databaseId: DATABASE_ID,
      tableId: RESULTS_TABLE_ID,
      rowId: row.$id,
      data: {
        gpa: semesterGPA === null
          ? ""
          : String(semesterGPA),

        cgpa: cumulativeGPA === null
          ? ""
          : String(cumulativeGPA)
      }
    });
  }

  return {
    rows,
    cgpa: cumulativeGPA,
    semesterGroups
  };
}

// ======================================================
// MAIN FUNCTION
// ======================================================

module.exports = async ({ req, res, log, error }) => {
  try {
    const method = req.method;

    const path =
      (req.path || "/").replace(/\/+$/, "") || "/";

    // --------------------------------------------------
    // HEALTH CHECK
    // --------------------------------------------------

    if (
      method === "GET" &&
      ["/", "/health"].includes(path)
    ) {
      return res.json({
        success: true,
        institution: INSTITUTION,
        service: "UMCAT-ACADEMIC-BACKEND",
        status: "online",
        version: "3.0.0",
        module: "Results Management"
      });
    }

    // --------------------------------------------------
    // ENVIRONMENT VALIDATION
    // --------------------------------------------------

    if (
      !DATABASE_ID ||
      !ADMIN_ID ||
      !process.env.APPWRITE_API_KEY ||
      !process.env.APPWRITE_ENDPOINT ||
      !process.env.APPWRITE_PROJECT_ID
    ) {
      return res.json({
        success: false,
        message:
          "Backend environment configuration is incomplete."
      }, 500);
    }

    // --------------------------------------------------
    // AUTHENTICATE ADMINISTRATOR
    // --------------------------------------------------

    await authenticateAdmin(req);

    const client = createClient();
    const db = new sdk.TablesDB(client);
    const body = getBody(req);

    // ==================================================
    // 1. ENTER STUDENT RESULTS
    // ==================================================

    if (
      method === "POST" &&
      path === "/admin/results"
    ) {
      const registrationNumber = requireText(
        body.registration_number,
        "Registration number"
      );

      const academicYear = requireText(
        body.academic_year,
        "Academic year"
      );

      const semester = requireText(
        body.semester,
        "Semester"
      );

      const courseCode = requireText(
        body.course_unit_code,
        "Course unit code"
      );

      const courseName = requireText(
        body.course_unit_name,
        "Course unit name"
      );

      const credits = Number(body.credit_units);

      if (
        !Number.isInteger(credits) ||
        credits <= 0
      ) {
        throw new Error(
          "Credit units must be a positive integer."
        );
      }

      const result = gradeResult(body.marks);

      const existing = await db.listRows({
        databaseId: DATABASE_ID,
        tableId: RESULTS_TABLE_ID,
        queries: [
          sdk.Query.equal(
            "registration_number",
            [registrationNumber]
          ),
          sdk.Query.equal(
            "academic_year",
            [academicYear]
          ),
          sdk.Query.equal(
            "semester",
            [semester]
          ),
          sdk.Query.equal(
            "course_unit_code",
            [courseCode]
          ),
          sdk.Query.limit(1)
        ]
      });

      if (existing.rows.length > 0) {
        return res.json({
          success: false,
          message:
            "This course unit already has a result for this period."
        }, 409);
      }

      const data = {
        registration_number: registrationNumber,
        academic_year: academicYear,
        semester: semester,
        course_unit_code: courseCode,
        course_unit_name: courseName,

        credit_units: String(credits),
        cu: String(credits),

        grade: result.grade,
        result_status: result.status,

        publication_status: "UNPUBLISHED",

        gpa: "",
        cgpa: ""
      };

      data.marks =
        result.grade === "MS"
          ? ""
          : String(Number(body.marks));

      const saved = await db.createRow({
        databaseId: DATABASE_ID,
        tableId: RESULTS_TABLE_ID,
        rowId: sdk.ID.unique(),
        data
      });

      const calculations = await recalculateStudent(
        db,
        registrationNumber
      );

      return res.json({
        success: true,
        message: "Student result saved successfully.",
        result: saved,
        cgpa: calculations.cgpa,
        grading: result
      }, 201);
    }

    // ==================================================
    // 2. EDIT UNPUBLISHED RESULTS
    // ==================================================

    const editMatch = path.match(
      /^\/admin\/results\/([^/]+)$/
    );

    if (
      method === "PATCH" &&
      editMatch
    ) {
      const rowId = editMatch[1];

      const row = await db.getRow({
        databaseId: DATABASE_ID,
        tableId: RESULTS_TABLE_ID,
        rowId
      });

      if (
        row.publication_status === "PUBLISHED"
      ) {
        return res.json({
          success: false,
          message:
            "Published results must be unpublished before editing."
        }, 409);
      }

      const marksProvided =
        Object.prototype.hasOwnProperty.call(
          body,
          "marks"
        );

      const credits =
        body.credit_units === undefined
          ? Number(row.credit_units)
          : Number(body.credit_units);

      if (
        !Number.isInteger(credits) ||
        credits <= 0
      ) {
        throw new Error(
          "Credit units must be a positive integer."
        );
      }

      const result = marksProvided
        ? gradeResult(body.marks)
        : {
            grade: row.grade,
            status: row.result_status
          };

      const data = {
        credit_units: String(credits),
        cu: String(credits),
        grade: result.grade,
        result_status: result.status
      };

      if (marksProvided) {
        data.marks =
          result.grade === "MS"
            ? ""
            : String(Number(body.marks));
      }

      const updated = await db.updateRow({
        databaseId: DATABASE_ID,
        tableId: RESULTS_TABLE_ID,
        rowId: rowId,
        data
      });

      const calculations = await recalculateStudent(
        db,
        row.registration_number
      );

      return res.json({
        success: true,
        message: "Result updated successfully.",
        result: updated,
        cgpa: calculations.cgpa
      });
    }

    // ==================================================
    // 3. LIST STUDENT RESULTS FOR ADMIN
    // ==================================================

    if (
      method === "GET" &&
      path === "/admin/results"
    ) {
      const registrationNumber = requireText(
        req.query?.registration_number,
        "Registration number"
      );

      const rows = await getStudentRows(
        db,
        registrationNumber
      );

      return res.json({
        success: true,
        registration_number: registrationNumber,
        total: rows.length,
        results: rows
      });
    }

    // ==================================================
    // 4. PUBLISH ACADEMIC RESULTS
    // ==================================================

    if (
      method === "POST" &&
      path === "/admin/results/publish"
    ) {
      const registrationNumber = requireText(
        body.registration_number,
        "Registration number"
      );

      const academicYear = requireText(
        body.academic_year,
        "Academic year"
      );

      const semester = requireText(
        body.semester,
        "Semester"
      );

      const rows = await getPeriodRows(
        db,
        registrationNumber,
        academicYear,
        semester
      );

      if (!rows.length) {
        return res.json({
          success: false,
          message:
            "No results found for this academic period."
        }, 404);
      }

      if (
        rows.some(row => row.grade === "MS")
      ) {
        return res.json({
          success: false,
          message:
            "Resolve missing results before publishing."
        }, 409);
      }

      let published = 0;

      for (const row of rows) {
        if (
          row.publication_status === "PUBLISHED"
        ) {
          continue;
        }

        await db.updateRow({
          databaseId: DATABASE_ID,
          tableId: RESULTS_TABLE_ID,
          rowId: row.$id,
          data: {
            publication_status: "PUBLISHED"
          }
        });

        published++;
      }

      return res.json({
        success: true,
        message: "Results published successfully.",
        published: published,
        total: rows.length,
        registration_number: registrationNumber,
        academic_year: academicYear,
        semester: semester
      });
    }

    // ==================================================
    // 5. UNPUBLISH RESULTS
    // ==================================================

    if (
      method === "POST" &&
      path === "/admin/results/unpublish"
    ) {
      const registrationNumber = requireText(
        body.registration_number,
        "Registration number"
      );

      const academicYear = requireText(
        body.academic_year,
        "Academic year"
      );

      const semester = requireText(
        body.semester,
        "Semester"
      );

      const rows = await getPeriodRows(
        db,
        registrationNumber,
        academicYear,
        semester
      );

      if (!rows.length) {
        return res.json({
          success: false,
          message: "No results found."
        }, 404);
      }

      let unpublished = 0;

      for (const row of rows) {
        if (
          row.publication_status !== "PUBLISHED"
        ) {
          continue;
        }

        await db.updateRow({
          databaseId: DATABASE_ID,
          tableId: RESULTS_TABLE_ID,
          rowId: row.$id,
          data: {
            publication_status: "UNPUBLISHED"
          }
        });

        unpublished++;
      }

      return res.json({
        success: true,
        message: "Results unpublished successfully.",
        unpublished: unpublished,
        total: rows.length
      });
    }

    // ==================================================
    // 6. OFFICIAL ACADEMIC TRANSCRIPT DATA
    // ==================================================

    if (
      method === "GET" &&
      path === "/admin/transcript"
    ) {
      const registrationNumber = requireText(
        req.query?.registration_number,
        "Registration number"
      );

      const rows = await getStudentRows(
        db,
        registrationNumber
      );

      const published = rows.filter(
        row =>
          row.publication_status === "PUBLISHED"
      );

      return res.json({
        success: true,
        institution: INSTITUTION,
        document: "OFFICIAL ACADEMIC TRANSCRIPT",
        registration_number: registrationNumber,
        total: published.length,
        results: published,
        cgpa: calculateGPA(published)
      });
    }

    // ==================================================
    // 7. ACADEMIC MARKS LEDGER DATA
    // ==================================================

    if (
      method === "GET" &&
      path === "/admin/ledger"
    ) {
      const registrationNumber = requireText(
        req.query?.registration_number,
        "Registration number"
      );

      const rows = await getStudentRows(
        db,
        registrationNumber
      );

      const published = rows.filter(
        row =>
          row.publication_status === "PUBLISHED"
      );

      return res.json({
        success: true,
        institution: INSTITUTION,
        document: "ACADEMIC MARKS LEDGER",
        registration_number: registrationNumber,
        total: published.length,
        results: published,
        cgpa: calculateGPA(published)
      });
    }

    // ==================================================
    // UNKNOWN ENDPOINT
    // ==================================================

    return res.json({
      success: false,
      message: "Endpoint not found.",
      endpoint: path
    }, 404);

  } catch (err) {

    error(
      "UMCAT Academic Backend: " +
      (err.message || "Unknown error")
    );

    const message = err.message || "";

    const denied =
      message.includes("Administrator access denied") ||
      message.includes("Please sign in");

    const statusCode = denied ? 403 : 400;

    return res.json({
      success: false,
      message: denied
        ? message
        : "Request failed.",
      detail: denied
        ? undefined
        : message
    }, statusCode);
  }
};
