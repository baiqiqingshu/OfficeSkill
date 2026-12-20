// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import Component from {{COMPONENT}}

enableAutoUnmount(afterEach)

it('reflects the required business outcome', async () => {
  const wrapper = mount(Component, { props: {} })
  expect(wrapper.exists()).toBe(true)
  throw new Error('TODO: interact with the component and assert rendered state or emitted events')
})
