import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatName(fullName: string | null | undefined): string {
  if (!fullName) return '';

  // Remove any trailing details like " - DEPARTMENT - LOCATION"
  // It's common in this app for names to come as "Name - Dept - Loc"
  const namePart = fullName.split(' - ')[0].trim();

  // Check if it's in "Lastname, Firstname" format
  if (namePart.includes(',')) {
    const parts = namePart.split(',').map(p => p.trim());
    if (parts.length >= 2) {
      // Return "Firstname Lastname"
      return `${parts[1]} ${parts[0]}`;
    }
  }

  // If it's already "Firstname Lastname" or just one word, return as is
  // Use title case for better presentation if it's all uppercase
  if (namePart === namePart.toUpperCase() && namePart.length > 3) {
    return namePart.split(' ')
      .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' ');
  }

  return namePart;
}

/**
 * Format date to dd-MMM-yyyy format (e.g., "02-Feb-2026")
 */
export function formatDate(dateString: string | Date | null | undefined): string {
  if (!dateString) return '';
  
  const date = dateString instanceof Date ? dateString : new Date(dateString);
  if (isNaN(date.getTime())) return '';
  
  const day = date.getDate().toString().padStart(2, '0');
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = monthNames[date.getMonth()];
  const year = date.getFullYear();
  return `${day}-${month}-${year}`;
}
