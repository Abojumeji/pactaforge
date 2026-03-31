import { useQuery } from '@tanstack/react-query';
import { fetchDeliveryJobs, fetchBountyContracts, fetchTradeEscrows } from '../lib/client';

export function useDeliveryJobs() {
  return useQuery({
    queryKey: ['deliveryJobs'],
    queryFn: fetchDeliveryJobs,
    refetchInterval: 15_000,
    staleTime: 10_000,
  });
}

export function useBountyContracts() {
  return useQuery({
    queryKey: ['bountyContracts'],
    queryFn: fetchBountyContracts,
    refetchInterval: 15_000,
    staleTime: 10_000,
  });
}

export function useTradeEscrows() {
  return useQuery({
    queryKey: ['tradeEscrows'],
    queryFn: fetchTradeEscrows,
    refetchInterval: 15_000,
    staleTime: 10_000,
  });
}
