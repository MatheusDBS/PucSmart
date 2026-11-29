import { Navigate, Route, Routes } from 'react-router-dom'
import Login from './pages/Login'
import StudentLayout from './pages/student/StudentLayout'
import StudentDisciplines from './pages/student/StudentDisciplines'
import Materials from './pages/student/Materials'
import Chat from './pages/student/Chat'
import Reviews from './pages/student/Reviews'
import Quizzes from './pages/student/Quizzes'
import QuizRunner from './pages/student/QuizRunner'
import TeacherLayout, { TeacherIndex } from './pages/teacher/TeacherLayout'
import Outcomes from './pages/teacher/Outcomes'
import TeacherModules from './pages/teacher/Modules'
import TeacherSettings from './pages/teacher/Settings'
import TeacherQuizzes from './pages/teacher/Quizzes'
import TeacherReport from './pages/teacher/Report'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Login />} />

      <Route path="/aluno" element={<StudentDisciplines />} />
      <Route path="/aluno/:disciplineId" element={<StudentLayout />}>
        <Route index element={<Navigate to="materiais" replace />} />
        <Route path="materiais" element={<Materials />} />
        <Route path="revisoes" element={<Reviews />} />
        <Route path="simulados" element={<Quizzes />} />
        <Route path="simulados/:quizId" element={<QuizRunner />} />
        <Route path="chatbot" element={<Chat />} />
      </Route>

      <Route path="/professor" element={<TeacherIndex />} />
      <Route path="/professor/:disciplineId" element={<TeacherLayout />}>
        <Route index element={<Navigate to="ras" replace />} />
        <Route path="ras" element={<Outcomes />} />
        <Route path="modulos" element={<TeacherModules />} />
        <Route path="parametros" element={<TeacherSettings />} />
        <Route path="simulados" element={<TeacherQuizzes />} />
        <Route path="relatorio" element={<TeacherReport />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
