const sdk = require("node-appwrite");

// ======================================================
// UMCAT SCHOOL OF JOURNALISM AND MASS COMMUNICATION
// ACADEMIC ADMINISTRATION BACKEND v4.0.0
// ======================================================

const INSTITUTION =
  "UMCAT SCHOOL OF JOURNALISM AND MASS COMMUNICATION";

const DATABASE_ID = process.env.APPWRITE_DATABASE_ID;
const ADMIN_ID = process.env.APPWRITE_ADMIN_USER_ID;

const STUDENTS_TABLE_ID = "6b1d410a00129f615a27";
const FEES_TABLE_ID = "6b1d45fd003461fc704a";
const RESULTS_TABLE_ID = "6b1d48ac00126d2a64c3";

// ======================================================
// GRADING SCALE
// ======================================================

const GRADES = [
  { min: 80, grade: "A", points: 5.0 },
  { min: 75, grade: "B+", points: 4.5 },
  { min: 70, grade: "B", points: 4.0 },
  { min: 65, grade: "C+", points: 3.5 },
  { min: 60, grade: "C", points: 3.0 },
  { min: 55, grade: "D+", points: 2.5 },
  { min: 50, grade: "D", points: 2.0 },
  { min: 0, grade: "F", points: 0 }
];

function gradeResult(marks) {
  if (marks === null || marks === undefined || marks === "") {
    return { grade: "MS", points: null, status: "MISSING" };
  }

  const value = Number(marks);

  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new Error("Marks must be between 0 and 100.");
  }

  const grade = GRADES.find(g => value >= g.min);

  return {
    grade: grade.grade,
    points: grade.points,
    status: value < 50 ? "RETAKE" : "PASS"
  };
}

// ======================================================
// APPWRITE
// ======================================================

function createClient() {
  return new sdk.Client()
    .setEndpoint(process.env.APPWRITE_ENDPOINT)
    .setProject(process.env.APPWRITE_PROJECT_ID)
    .setKey(process.env.APPWRITE_API_KEY);
}

function getDatabase() {
  return new sdk.TablesDB(createClient());
}

// ======================================================
// AUTHENTICATION
// ======================================================

async function authenticateAdmin(req) {
  const headers = req.headers || {};

  const jwt =
    headers["x-appwrite-user-jwt"] ||
    headers["X-Appwrite-User-JWT"];

  if (!jwt) {
    throw new Error("Please sign in before accessing administration.");
  }

  const client = new sdk.Client()
    .setEndpoint(process.env.APPWRITE_ENDPOINT)
    .setProject(process.env.APPWRITE_PROJECT_ID)
    .setJWT(jwt);

  const account = new sdk.Account(client);
  const user = await account.get();

  if (!ADMIN_ID || user.$id !== ADMIN_ID) {
    throw new Error("Administrator access denied.");
  }

  return user;
}

// ======================================================
// REQUEST HELPERS
// ======================================================

function getBody(req) {
  if (req.bodyJson && typeof req.bodyJson === "object") {
    return req.bodyJson;
  }

  if (typeof req.bodyText === "string" && req.bodyText.trim()) {
    return JSON.parse(req.bodyText);
  }

  return {};
}

function requireText(value, field) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(field + " is required.");
  }

  return value.trim();
}

function optionalText(value) {
  return value === undefined || value === null
    ? ""
    : String(value).trim();
}

function queryValue(req, key) {
  return req.query ? req.query[key] : undefined;
}

function jsonError(res, message, status = 400) {
  return res.json({
    success: false,
    message
  }, status);
}

// ======================================================
// DATABASE HELPERS
// ======================================================

async function listAllRows(db, tableId, filters = []) {
  let rows = [];
  let offset = 0;

  while (true) {
    const result = await db.listRows({
      databaseId: DATABASE_ID,
      tableId,
      queries: [
        ...filters,
        sdk.Query.limit(100),
        sdk.Query.offset(offset)
      ]
    });

    rows.push(...result.rows);

    if (result.rows.length < 100) break;

    offset += 100;
  }

  return rows;
}

async function getStudentResults(db, registrationNumber) {
  return listAllRows(db, RESULTS_TABLE_ID, [
    sdk.Query.equal("registration_number", [registrationNumber])
  ]);
}

async function getPeriodResults(
  db,
  registrationNumber,
  academicYear,
  semester
) {
  return listAllRows(db, RESULTS_TABLE_ID, [
    sdk.Query.equal("registration_number", [registrationNumber]),
    sdk.Query.equal("academic_year", [academicYear]),
    sdk.Query.equal("semester", [semester])
  ]);
}

// ======================================================
// GPA AND CGPA
// ======================================================

function calculateGPA(rows) {
  let weightedPoints = 0;
  let totalCredits = 0;

  for (const row of rows) {
    if (row.grade === "MS") continue;

    const credits = Number(row.credit_units);
    const grade = GRADES.find(g => g.grade === row.grade);

    if (!grade || !Number.isFinite(credits) || credits <= 0) {
      continue;
    }

    weightedPoints += credits * grade.points;
    totalCredits += credits;
  }

  return totalCredits
    ? Number((weightedPoints / totalCredits).toFixed(2))
    : null;
}

async function recalculateStudent(db, registrationNumber) {
  const rows = await getStudentResults(db, registrationNumber);
  const groups = {};

  for (const row of rows) {
    const key = `${row.academic_year}|${row.semester}`;
    groups[key] ||= [];
    groups[key].push(row);
  }

  const cgpa = calculateGPA(rows);

  for (const row of rows) {
    const key = `${row.academic_year}|${row.semester}`;
    const gpa = calculateGPA(groups[key]);

    await db.updateRow({
      databaseId: DATABASE_ID,
      tableId: RESULTS_TABLE_ID,
      rowId: row.$id,
      data: {
        gpa: gpa === null ? "" : String(gpa),
        cgpa: cgpa === null ? "" : String(cgpa)
      }
    });
  }

  return { rows, cgpa, groups };
}

// ======================================================
// STUDENT MANAGEMENT
// ======================================================

async function listStudents(db, req) {
  const registration = optionalText(
    queryValue(req, "registration_number")
  );

  const rows = await listAllRows(db, STUDENTS_TABLE_ID);

  const filtered = registration
    ? rows.filter(row =>
        String(row.registration_number || "")
          .toLowerCase()
          .includes(registration.toLowerCase())
      )
    : rows;

  return filtered;
}

async function createStudent(db, body) {
  const registration = requireText(
    body.registration_number,
    "Registration number"
  );

  const programme = requireText(
    body.programme,
    "Programme"
  );

  const existing = await listAllRows(db, STUDENTS_TABLE_ID, [
    sdk.Query.equal("registration_number", [registration])
  ]);

  if (existing.length) {
    throw new Error("This registration number already exists.");
  }

  // These fields correspond to the student registration form.
  const data = {
    registration_number: registration,
    programme,
    academic_year: optionalText(body.academic_year),
    semester: optionalText(body.semester),
    phone: optionalText(body.phone),
    email: optionalText(body.email),
    date_of_birth: optionalText(body.date_of_birth),
    gender: optionalText(body.gender),
    nationality: optionalText(body.nationality),
    national_id: optionalText(body.national_id)
  };

  return db.createRow({
    databaseId: DATABASE_ID,
    tableId: STUDENTS_TABLE_ID,
    rowId: sdk.ID.unique(),
    data
  });
}

// ======================================================
// FEES MANAGEMENT
// ======================================================

async function listFees(db, req) {
  const registration = optionalText(
    queryValue(req, "registration_number")
  );

  const rows = await listAllRows(db, FEES_TABLE_ID);

  return registration
    ? rows.filter(row =>
        row.registration_number === registration
      )
    : rows;
}

async function createFee(db, body) {
  const registration = requireText(
    body.registration_number,
    "Registration number"
  );

  const studentName = optionalText(body.student_name);
  const details = requireText(body.details, "Fee description");

  const feeAmount = Number(body.fee_amount || 0);
  const amountPaid = Number(body.amount_paid || 0);

  if (
    !Number.isFinite(feeAmount) ||
    !Number.isFinite(amountPaid) ||
    feeAmount < 0 ||
    amountPaid < 0
  ) {
    throw new Error("Fee amounts must be valid non-negative numbers.");
  }

  if (amountPaid > feeAmount) {
    throw new Error("Amount paid cannot exceed the fee amount.");
  }

  const balance = feeAmount - amountPaid;

  const data = {
    registration_number: registration,
    student_name: studentName,
    fee_amount: String(feeAmount),
    amount_paid: String(amountPaid),
    transaction_date: optionalText(body.transaction_date) ||
      new Date().toISOString().slice(0, 10),
    details,
    debit: String(feeAmount),
    credit: String(amountPaid),
    balance: String(balance),
    student_photos: optionalText(body.student_photos)
  };

  return db.createRow({
    databaseId: DATABASE_ID,
    tableId: FEES_TABLE_ID,
    rowId: sdk.ID.unique(),
    data
  });
}

// ======================================================
// MAIN FUNCTION
// ======================================================

module.exports = async ({ req, res, log, error }) => {
  try {
    const method = req.method;
    const path = (req.path || "/").replace(/\/+$/, "") || "/";

    // HEALTH CHECK
    if (method === "GET" && ["/", "/health"].includes(path)) {
      return res.json({
        success: true,
        institution: INSTITUTION,
        service: "UMCAT-ACADEMIC-BACKEND",
        status: "online",
        version: "4.0.0",
        modules: [
          "Student Management",
          "Results Management",
          "Fees Management",
          "Academic Reports"
        ]
      });
    }

    // ENVIRONMENT CHECK
    if (
      !DATABASE_ID ||
      !ADMIN_ID ||
      !process.env.APPWRITE_API_KEY ||
      !process.env.APPWRITE_ENDPOINT ||
      !process.env.APPWRITE_PROJECT_ID
    ) {
      return jsonError(
        res,
        "Backend environment configuration is incomplete.",
        500
      );
    }

    // ADMIN AUTHENTICATION
    await authenticateAdmin(req);

    const db = getDatabase();
    const body = getBody(req);

    // --------------------------------------------------
    // STUDENTS: LIST
    // GET /admin/students
    // --------------------------------------------------

    if (method === "GET" && path === "/admin/students") {
      const students = await listStudents(db, req);

      return res.json({
        success: true,
        total: students.length,
        students
      });
    }

    // --------------------------------------------------
    // STUDENTS: REGISTER
    // POST /admin/students
    // --------------------------------------------------

    if (method === "POST" && path === "/admin/students") {
      const student = await createStudent(db, body);

      return res.json({
        success: true,
        message: "Student registered successfully.",
        student
      }, 201);
    }

    // --------------------------------------------------
    // STUDENTS: UPDATE
    // PATCH /admin/students/{rowId}
    // --------------------------------------------------

    const studentMatch = path.match(/^\/admin\/students\/([^/]+)$/);

    if (method === "PATCH" && studentMatch) {
      const rowId = studentMatch[1];

      const existing = await db.getRow({
        databaseId: DATABASE_ID,
        tableId: STUDENTS_TABLE_ID,
        rowId
      });

      const allowed = [
        "registration_number",
        "programme",
        "academic_year",
        "semester",
        "phone",
        "email",
        "date_of_birth",
        "gender",
        "nationality",
        "national_id"
      ];

      const data = {};

      for (const field of allowed) {
        if (body[field] !== undefined) {
          data[field] = optionalText(body[field]);
        }
      }

      if (!Object.keys(data).length) {
        return jsonError(res, "No student fields supplied.");
      }

      if (
        data.registration_number &&
        data.registration_number !== existing.registration_number
      ) {
        const duplicate = await listAllRows(db, STUDENTS_TABLE_ID, [
          sdk.Query.equal(
            "registration_number",
            [data.registration_number]
          )
        ]);

        if (duplicate.some(row => row.$id !== rowId)) {
          return jsonError(
            res,
            "Registration number already belongs to another student.",
            409
          );
        }
      }

      const updated = await db.updateRow({
        databaseId: DATABASE_ID,
        tableId: STUDENTS_TABLE_ID,
        rowId,
        data
      });

      return res.json({
        success: true,
        message: "Student record updated.",
        student: updated
      });
    }

    // --------------------------------------------------
    // FEES: LIST
    // GET /admin/fees
    // GET /admin/fees?registration_number=...
    // --------------------------------------------------

    if (method === "GET" && path === "/admin/fees") {
      const fees = await listFees(db, req);

      const totals = fees.reduce((acc, row) => {
        acc.fee_amount += Number(row.fee_amount || 0);
        acc.amount_paid += Number(row.amount_paid || 0);
        acc.balance += Number(row.balance || 0);
        return acc;
      }, {
        fee_amount: 0,
        amount_paid: 0,
        balance: 0
      });

      return res.json({
        success: true,
        total: fees.length,
        totals,
        fees
      });
    }

    // --------------------------------------------------
    // FEES: RECORD PAYMENT
    // POST /admin/fees
    // --------------------------------------------------

    if (method === "POST" && path === "/admin/fees") {
      const fee = await createFee(db, body);

      return res.json({
        success: true,
        message: "Fee record saved successfully.",
        fee
      }, 201);
    }

    // --------------------------------------------------
    // RESULTS: ENTER
    // POST /admin/results
    // --------------------------------------------------

    if (method === "POST" && path === "/admin/results") {
      const registration = requireText(
        body.registration_number, "Registration number"
      );

      const year = requireText(body.academic_year, "Academic year");
      const semester = requireText(body.semester, "Semester");

      const code = requireText(
        body.course_unit_code, "Course unit code"
      );

      const name = requireText(
        body.course_unit_name, "Course unit name"
      );

      const credits = Number(body.credit_units);

      if (!Number.isInteger(credits) || credits <= 0) {
        throw new Error("Credit units must be a positive integer.");
      }

      const grading = gradeResult(body.marks);

      const existing = await db.listRows({
        databaseId: DATABASE_ID,
        tableId: RESULTS_TABLE_ID,
        queries: [
          sdk.Query.equal("registration_number", [registration]),
          sdk.Query.equal("academic_year", [year]),
          sdk.Query.equal("semester", [semester]),
          sdk.Query.equal("course_unit_code", [code]),
          sdk.Query.limit(1)
        ]
      });

      if (existing.rows.length) {
        return jsonError(
          res,
          "This course unit already has a result for this period.",
          409
        );
      }

      const data = {
        registration_number: registration,
        academic_year: year,
        semester,
        course_unit_code: code,
        course_unit_name: name,
        credit_units: String(credits),
        cu: String(credits),
        marks: grading.grade === "MS" ? "" : String(Number(body.marks)),
        grade: grading.grade,
        result_status: grading.status,
        publication_status: "UNPUBLISHED",
        gpa: "",
        cgpa: ""
      };

      const saved = await db.createRow({
        databaseId: DATABASE_ID,
        tableId: RESULTS_TABLE_ID,
        rowId: sdk.ID.unique(),
        data
      });

      const calculation = await recalculateStudent(db, registration);

      return res.json({
        success: true,
        message: "Student result saved successfully.",
        result: saved,
        cgpa: calculation.cgpa,
        grading
      }, 201);
    }

    // RESULTS: LIST
    if (method === "GET" && path === "/admin/results") {
      const registration = requireText(
        queryValue(req, "registration_number"),
        "Registration number"
      );

      const results = await getStudentResults(db, registration);

      return res.json({
        success: true,
        registration_number: registration,
        total: results.length,
        results
      });
    }

    // RESULTS: EDIT UNPUBLISHED
    const resultMatch = path.match(/^\/admin\/results\/([^/]+)$/);

    if (method === "PATCH" && resultMatch) {
      const rowId = resultMatch[1];

      const row = await db.getRow({
        databaseId: DATABASE_ID,
        tableId: RESULTS_TABLE_ID,
        rowId
      });

      if (row.publication_status === "PUBLISHED") {
        return jsonError(
          res,
          "Unpublish results before editing.",
          409
        );
      }

      const credits = body.credit_units === undefined
        ? Number(row.credit_units)
        : Number(body.credit_units);

      if (!Number.isInteger(credits) || credits <= 0) {
        throw new Error("Credit units must be a positive integer.");
      }

      const data = {
        credit_units: String(credits),
        cu: String(credits)
      };

      if (body.marks !== undefined) {
        const grading = gradeResult(body.marks);

        data.marks = grading.grade === "MS"
          ? ""
          : String(Number(body.marks));

        data.grade = grading.grade;
        data.result_status = grading.status;
      }

      const updated = await db.updateRow({
        databaseId: DATABASE_ID,
        tableId: RESULTS_TABLE_ID,
        rowId,
        data
      });

      const calculation = await recalculateStudent(
        db,
        row.registration_number
      );

      return res.json({
        success: true,
        message: "Result updated successfully.",
        result: updated,
        cgpa: calculation.cgpa
      });
    }

    // RESULTS: PUBLISH
    if (method === "POST" && path === "/admin/results/publish") {
      const registration = requireText(
        body.registration_number, "Registration number"
      );

      const year = requireText(body.academic_year, "Academic year");
      const semester = requireText(body.semester, "Semester");

      const rows = await getPeriodResults(
        db, registration, year, semester
      );

      if (!rows.length) {
        return jsonError(res, "No results found for this period.", 404);
      }

      if (rows.some(row => row.grade === "MS")) {
        return jsonError(
          res,
          "Resolve missing results before publishing.",
          409
        );
      }

      let published = 0;

      for (const row of rows) {
        if (row.publication_status === "PUBLISHED") continue;

        await db.updateRow({
          databaseId: DATABASE_ID,
          tableId: RESULTS_TABLE_ID,
          rowId: row.$id,
          data: { publication_status: "PUBLISHED" }
        });

        published++;
      }

      return res.json({
        success: true,
        message: "Results published successfully.",
        published,
        total: rows.length
      });
    }

    // RESULTS: UNPUBLISH
    if (method === "POST" && path === "/admin/results/unpublish") {
      const registration = requireText(
        body.registration_number, "Registration number"
      );

      const year = requireText(body.academic_year, "Academic year");
      const semester = requireText(body.semester, "Semester");

      const rows = await getPeriodResults(
        db, registration, year, semester
      );

      if (!rows.length) {
        return jsonError(res, "No results found.", 404);
      }

      let unpublished = 0;

      for (const row of rows) {
        if (row.publication_status !== "PUBLISHED") continue;

        await db.updateRow({
          databaseId: DATABASE_ID,
          tableId: RESULTS_TABLE_ID,
          rowId: row.$id,
          data: { publication_status: "UNPUBLISHED" }
        });

        unpublished++;
      }

      return res.json({
        success: true,
        message: "Results unpublished successfully.",
        unpublished,
        total: rows.length
      });
    }

    // TRANSCRIPT AND MARKS LEDGER
    if (
      method === "GET" &&
      ["/admin/transcript", "/admin/ledger"].includes(path)
    ) {
      const registration = requireText(
        queryValue(req, "registration_number"),
        "Registration number"
      );

      const rows = await getStudentResults(db, registration);

      const published = rows.filter(
        row => row.publication_status === "PUBLISHED"
      );

      return res.json({
        success: true,
        institution: INSTITUTION,
        document: path.endsWith("transcript")
          ? "OFFICIAL ACADEMIC TRANSCRIPT"
          : "ACADEMIC MARKS LEDGER",
        registration_number: registration,
        total: published.length,
        results: published,
        cgpa: calculateGPA(published)
      });
    }

    return jsonError(
      res,
      "Endpoint not found: " + path,
      404
    );

  } catch (err) {
    error("UMCAT Backend: " + (err.message || "Unknown error"));

    const message = err.message || "Request failed.";

    const denied =
      message.includes("Administrator access denied") ||
      message.includes("Please sign in");

    return res.json({
      success: false,
      message: denied ? message : "Request failed.",
      detail: denied ? undefined : message
    }, denied ? 403 : 400);
  }
};
