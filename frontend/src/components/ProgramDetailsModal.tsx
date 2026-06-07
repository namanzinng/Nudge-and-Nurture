import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { X } from 'lucide-react';
import { formatDate } from '@/lib/utils';

interface ProgramDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ProgramDetailsModal = ({ isOpen, onClose }: ProgramDetailsModalProps) => {
  const { activeProgram } = useAuth();

  if (!isOpen || !activeProgram) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 backdrop-blur-sm" onClick={onClose}>
      <Card className="max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <CardHeader>
          <div className="flex justify-between items-center">
            <div>
              <CardTitle>Program Details</CardTitle>
              <CardDescription>Active mentorship program information</CardDescription>
            </div>
            <Button
              onClick={onClose}
              variant="ghost"
              size="icon"
              className="h-8 w-8"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="border-l-4 border-primary pl-4">
            <h3 className="text-2xl font-semibold mb-2">{activeProgram.title}</h3>
          </div>
          
          <div className="grid grid-cols-1 gap-4">
            <div className="p-4 bg-muted/50 rounded-lg">
              <p className="text-xs font-medium text-muted-foreground mb-2">Start Date</p>
              <p className="text-lg font-semibold">{formatDate(activeProgram.start_date)}</p>
            </div>
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div className="p-4 bg-muted/50 rounded-lg">
              <p className="text-xs font-medium text-muted-foreground mb-2">Mentor Grades</p>
              <p className="text-lg font-semibold">{Array.isArray(activeProgram.mentor_grades) ? activeProgram.mentor_grades.join(', ') : activeProgram.mentor_grades}</p>
            </div>
            <div className="p-4 bg-muted/50 rounded-lg">
              <p className="text-xs font-medium text-muted-foreground mb-2">Mentee Grades</p>
              <p className="text-lg font-semibold">{Array.isArray(activeProgram.mentee_grades) ? activeProgram.mentee_grades.join(', ') : activeProgram.mentee_grades}</p>
            </div>
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div className="p-4 bg-muted/50 rounded-lg">
              <p className="text-xs font-medium text-muted-foreground mb-2">Token Points</p>
              <p className="text-3xl font-bold text-primary">{activeProgram.token_points}</p>
            </div>
            <div className="p-4 bg-muted/50 rounded-lg">
              <p className="text-xs font-medium text-muted-foreground mb-2">Max allocation per Mentor</p>
              <p className="text-3xl font-bold text-primary">{activeProgram.max_points_per_mentor}</p>
            </div>
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div className="p-4 bg-muted/50 rounded-lg">
              <p className="text-xs font-medium text-muted-foreground mb-2">Mentor Selection</p>
              <p className="text-3xl font-bold text-primary">Min 2 - Max {activeProgram.max_mentor_selection}</p>
            </div>
            <div className="p-4 bg-muted/50 rounded-lg">
              <p className="text-xs font-medium text-muted-foreground mb-2">Max Mentees Per Mentor</p>
              <p className="text-3xl font-bold text-primary">{activeProgram.max_mentee_per_mentor}</p>
            </div>
          </div>
          
          <div className="flex justify-end pt-4">
            <Button onClick={onClose}>
              Access Dashboard
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
