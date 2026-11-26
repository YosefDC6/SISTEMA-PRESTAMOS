import jwt from 'jsonwebtoken';

// Los tokens de personal y de estudiantes se firman con secretos distintos,
// así un token de estudiante nunca es aceptado por las rutas del personal.
function staffSecret() {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET no está configurado.');
  return s;
}

function studentSecret() {
  return process.env.JWT_STUDENT_SECRET || `${staffSecret()}::student`;
}

const EXPIRES = process.env.JWT_EXPIRES_IN || '8h';

export const signStaffToken = (user) =>
  jwt.sign(
    { id: user.id, username: user.username, role: user.role, full_name: user.full_name },
    staffSecret(),
    { expiresIn: EXPIRES }
  );

export const signStudentToken = (student) =>
  jwt.sign(
    { id: student.id, control_number: student.control_number, full_name: student.full_name, role: 'student' },
    studentSecret(),
    { expiresIn: EXPIRES }
  );

export const verifyStaffToken = (token) => {
  const decoded = jwt.verify(token, staffSecret());
  if (!['admin', 'aux'].includes(decoded.role)) throw new Error('Rol inválido');
  return decoded;
};

export const verifyStudentToken = (token) => {
  const decoded = jwt.verify(token, studentSecret());
  if (decoded.role !== 'student') throw new Error('Rol inválido');
  return decoded;
};

export const extractBearer = (req) => {
  const h = req.headers.authorization;
  if (!h || !h.startsWith('Bearer ')) return null;
  return h.slice(7).trim() || null;
};
