import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Une clases de Tailwind. Va en su propio archivo para que los componentes base no arrastren
 * DOMPurify (y con él el trozo de markdown) a la primera carga.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
