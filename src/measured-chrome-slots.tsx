import { createContext, type Ref, useCallback, useContext, useEffect, useState } from 'react';

import {
  DefaultFooter,
  DefaultHeader,
  type FooterSlotProps,
  type GraphSlots,
  type HeaderSlotProps,
} from '@graphysdk/react';

type ReportHeight = (heightPx: number) => void;

interface ChromeHeightReporters {
  reportHeaderHeight: ReportHeight;
  reportFooterHeight: ReportHeight;
}

/**
 * Receives the heights Graphy's header and footer render at. A fixed-size chart lays its panel out in what they
 * leave, so the page adds them to the chart's height to keep every tile exactly its size in pixels.
 */
export const ChromeHeightContext = createContext<ChromeHeightReporters | null>(null);

const assignRef = (ref: Ref<HTMLDivElement> | undefined, node: HTMLDivElement | null) => {
  if (typeof ref === 'function') {
    ref(node);
  } else if (ref) {
    ref.current = node;
  }
};

const useHeightReportingRef = (
  forwardedRef: Ref<HTMLDivElement> | undefined,
  reportHeight: ReportHeight | undefined
) => {
  const [node, setNode] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!node || !reportHeight) {
      return;
    }
    const observer = new ResizeObserver(() => reportHeight(node.offsetHeight));
    observer.observe(node);
    return () => {
      observer.disconnect();
      reportHeight(0);
    };
  }, [node, reportHeight]);

  return useCallback(
    (nextNode: HTMLDivElement | null) => {
      setNode(nextNode);
      assignRef(forwardedRef, nextNode);
    },
    [forwardedRef]
  );
};

const MeasuredHeader = ({ ref, ...props }: HeaderSlotProps) => {
  const reporters = useContext(ChromeHeightContext);
  const measuredRef = useHeightReportingRef(ref, reporters?.reportHeaderHeight);
  return <DefaultHeader ref={measuredRef} {...props} />;
};

const MeasuredFooter = ({ ref, ...props }: FooterSlotProps) => {
  const reporters = useContext(ChromeHeightContext);
  const measuredRef = useHeightReportingRef(ref, reporters?.reportFooterHeight);
  return <DefaultFooter ref={measuredRef} {...props} />;
};

export const MEASURED_CHROME_SLOTS: GraphSlots = { Header: MeasuredHeader, Footer: MeasuredFooter };
