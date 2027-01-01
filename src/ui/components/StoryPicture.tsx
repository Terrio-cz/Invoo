import { EXAMPLE_QR } from '../exampleQr';
import { Eyes } from './Eyes';
import { Plane } from './Plane';
import { QrCode } from './QrCode';

export type StoryStep = 'filled' | 'sent' | 'watched' | 'paid';

interface StoryPictureProps {
  step: StoryStep;
  number: string;
  due: string;
  amount: string;
  stamp: string;
}

/** The small picture of a step where the story has no 3D sheet. It says nothing the words do not. */
export function StoryPicture({ step, number, due, amount, stamp }: StoryPictureProps) {
  return (
    <div className={`step-pic step-pic--${step}`} aria-hidden="true">
      {step === 'sent' ? (
        <Plane size={120} />
      ) : step === 'filled' ? (
        <>
          <span className="step-pic__card">
            <strong>{number}</strong>
            {amount}
          </span>
          <QrCode text={EXAMPLE_QR} />
        </>
      ) : step === 'watched' ? (
        <span className="step-pic__card">
          <strong>{amount}</strong>
          splatnost {due}
        </span>
      ) : (
        <span className="step-pic__stamp">
          <Eyes size={18} mood="happy" variant="outline" />
          {stamp}
        </span>
      )}
    </div>
  );
}
