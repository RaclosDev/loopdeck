import { useEffect, useRef, type ReactNode } from 'react';
import { CheckCircle2 } from 'lucide-react';

/** Final de un test o de un bloque. Recibe el foco: el botón que se pulsó ya no está. */
export default function QuizFinished({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  actions: ReactNode;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    titleRef.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="study-container quiz-finished">
      <CheckCircle2 className="quiz-finished__icon" size={40} aria-hidden="true" />
      <h1 ref={titleRef} tabIndex={-1}>
        {title}
      </h1>
      <p>{children}</p>
      <div className="quiz-finished__actions">{actions}</div>
    </div>
  );
}
